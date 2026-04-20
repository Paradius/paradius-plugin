import { readFile, readdir, stat, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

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
}

export async function diskSweep(cwd: string): Promise<DiskSweepResult> {
  let removedTmp = 0;
  let removedOrphans = 0;
  const base = join(cwd, ".cursor-session");
  try {
    removedTmp = await sweepTmp(base);
    removedOrphans = await sweepOrphanAttachments(cwd);
  } catch {
    /* best-effort */
  }
  return { removedTmp, removedOrphans };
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
