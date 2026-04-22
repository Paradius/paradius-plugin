import { readFile, readdir, stat, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

import { type BudgetState, BudgetStateSchema } from "../config/budget.js";
import { logParadius } from "./logger.js";

const TMP_STALE_MS = 10 * 60_000;
/**
 * Rotation `.tmp` files (`paradius.ndjson.YYYY-MM-DD[.N].tmp`) are owned by
 * the logger's own recovery path (`completeOrphanRotations`). diskSweep is a
 * backstop for truly dead state: only touch them when they are clearly
 * abandoned. 7 days is well beyond any realistic rotation window.
 */
const ROTATION_TMP_STALE_MS = 7 * 24 * 60 * 60_000;
const ATOMIC_TMP_RE = /\.tmp-\d+-[0-9a-f]+$/;
const ROTATION_TMP_RE = /^paradius\.ndjson\.\d{4}-\d{2}-\d{2}(?:\.\d+)?\.tmp$/;

export interface DiskSweepResult {
  removedTmp: number;
  removedOrphans: number;
  removedBudget: number;
}

const DEFAULT_BUDGET_SWEEP = { maxAgeDays: 30, maxSessions: 10 };

function activePlanBlocksBudgetSweep(plan: BudgetState["active_plan"]): boolean {
  if (!plan || !Array.isArray(plan.subtasks) || plan.subtasks.length === 0) {
    return false;
  }
  return plan.subtasks.some((s) => s.status !== "done" && s.status !== "failed");
}

/**
 * Retention for `.cursor-session/budget/*.json`: among files older than `maxAgeDays`,
 * keep the `maxSessions` most recently modified; delete the rest. Current session
 * and budgets with a non-finished active plan are never deleted. `.session.done`
 * does not skip deletion. Corrupt JSON is skipped (warning logged, file kept).
 */
export async function sweepBudgetFiles(
  cwd: string,
  currentSessionId: string | undefined,
  opts: { maxAgeDays: number; maxSessions: number },
): Promise<number> {
  const budgetDir = join(cwd, ".cursor-session", "budget");
  let names: string[];
  try {
    names = await readdir(budgetDir);
  } catch {
    return 0;
  }
  const maxAgeMs = opts.maxAgeDays * 24 * 60 * 60 * 1000;
  const now = Date.now();
  type OldEntry = { path: string; mtimeMs: number };
  const oldPool: OldEntry[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const sessionId = name.slice(0, -".json".length);
    if (sessionId === currentSessionId) continue;
    const p = join(budgetDir, name);
    let st: Awaited<ReturnType<typeof stat>>;
    try {
      st = await stat(p);
    } catch {
      continue;
    }
    if (!st.isFile()) continue;
    if (now - st.mtimeMs <= maxAgeMs) continue;
    let raw: string;
    try {
      raw = await readFile(p, "utf8");
    } catch {
      continue;
    }
    let parsed: ReturnType<typeof BudgetStateSchema.safeParse> | null = null;
    try {
      const json = JSON.parse(raw) as unknown;
      parsed = BudgetStateSchema.safeParse(json);
    } catch {
      await logParadius(cwd, {
        event: "hook.diskSweepBudgetInvalid",
        reason: "json_parse",
        file: `budget/${name}`,
      });
      continue;
    }
    if (!parsed || !parsed.success) {
      await logParadius(cwd, {
        event: "hook.diskSweepBudgetInvalid",
        reason: "schema",
        file: `budget/${name}`,
      });
      continue;
    }
    if (activePlanBlocksBudgetSweep(parsed.data.active_plan)) continue;
    oldPool.push({ path: p, mtimeMs: st.mtimeMs });
  }
  oldPool.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const victims = oldPool.slice(opts.maxSessions);
  let removed = 0;
  for (const v of victims) {
    try {
      await unlink(v.path);
      removed += 1;
    } catch {
      /* skip */
    }
  }
  return removed;
}

export async function diskSweep(
  cwd: string,
  opts?: {
    currentSessionId?: string;
    maxAgeDays?: number;
    maxSessions?: number;
  },
): Promise<DiskSweepResult> {
  let removedTmp = 0;
  let removedOrphans = 0;
  let removedBudget = 0;
  const base = join(cwd, ".cursor-session");
  const maxAgeDays = opts?.maxAgeDays ?? DEFAULT_BUDGET_SWEEP.maxAgeDays;
  const maxSessions = opts?.maxSessions ?? DEFAULT_BUDGET_SWEEP.maxSessions;
  try {
    removedTmp = await sweepTmp(base);
    removedOrphans = await sweepOrphanAttachments(cwd);
    removedBudget = await sweepBudgetFiles(cwd, opts?.currentSessionId, {
      maxAgeDays,
      maxSessions,
    });
  } catch {
    /* best-effort */
  }
  return { removedTmp, removedOrphans, removedBudget };
}

async function sweepTmp(base: string): Promise<number> {
  let count = 0;
  async function walk(dir: string): Promise<void> {
    let entries: Awaited<ReturnType<typeof readdir<{ withFileTypes: true }>>>;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        await walk(p);
        continue;
      }
      if (ATOMIC_TMP_RE.test(e.name)) {
        try {
          const st = await stat(p);
          if (Date.now() - st.mtimeMs > TMP_STALE_MS) {
            await unlink(p);
            count += 1;
          }
        } catch {
          /* skip */
        }
        continue;
      }
      if (ROTATION_TMP_RE.test(e.name)) {
        // Only sweep rotation tmps that are very old AND whose `.gz` sibling
        // never materialized. The logger's own recovery handles the common
        // case; this is a dead-state backstop.
        try {
          const st = await stat(p);
          if (Date.now() - st.mtimeMs <= ROTATION_TMP_STALE_MS) continue;
          const gzSibling = join(dirname(p), `${e.name.slice(0, -".tmp".length)}.gz`);
          try {
            await stat(gzSibling);
            continue;
          } catch {
            /* no .gz sibling: safe to drop this dead tmp */
          }
          await unlink(p);
          count += 1;
        } catch {
          /* skip */
        }
      }
    }
  }
  await walk(base);
  return count;
}

async function sweepOrphanAttachments(cwd: string): Promise<number> {
  let count = 0;
  const root = join(cwd, ".cursor-session", "attachments");
  let sessionIds: string[];
  try {
    sessionIds = await readdir(root);
  } catch {
    return 0;
  }
  for (const sid of sessionIds) {
    const attDir = join(root, sid);
    let files: string[];
    try {
      files = await readdir(attDir);
    } catch {
      continue;
    }
    if (!files.includes("manifest.json")) continue;
    let manifest: { entries?: { file?: string }[] };
    try {
      manifest = JSON.parse(await readFile(join(attDir, "manifest.json"), "utf8")) as {
        entries?: { file?: string }[];
      };
    } catch {
      continue;
    }
    const listed = new Set<string>(
      (manifest.entries ?? [])
        .map((e) => e.file)
        .filter((name): name is string => typeof name === "string" && name.length > 0),
    );
    for (const f of files) {
      if (f === "manifest.json") continue;
      if (!listed.has(f)) {
        try {
          await unlink(join(attDir, f));
          count += 1;
        } catch {
          /* skip */
        }
      }
    }
  }
  return count;
}
