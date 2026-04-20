import type { Stats } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import {
  type ActivePlan,
  type BudgetState,
  BudgetStateSchema,
  getBudgetPath,
} from "../config/budget.js";
import { isValidSessionId } from "./session-id.js";
import { readSessionMarker, sessionMarkerIndicatesClosed } from "./session-marker.js";
import { sessionDir } from "./session-state.js";

export { SESSION_DONE_FILENAME } from "./session-marker.js";

export interface DispatchNode {
  id: string;
  parent_id?: string;
  role: string;
  tier: string;
  status: string;
  started_at: string;
  ended_at: string;
  tokens_in: number;
  tokens_out: number;
  children: DispatchNode[];
}

export interface BreadcrumbSummary {
  file: string;
  role?: string;
  task?: string;
  snippet: string;
}

export interface SubtaskRecoverySummary {
  id: string;
  title: string;
  status: string;
  /** Prefer `budget.active_plan.subtasks[i].decisions`; fill from breadcrumb `decision:` lines only when empty. */
  decisions: string[];
  breadcrumb_path?: string;
}

export interface SessionSummary {
  sessionId: string;
  startedAt: string;
  lastActivity: string;
  status: "active" | "stale" | "completed";
  dispatches: DispatchNode[];
  budget: { tokensIn: number; tokensOut: number };
  lastN: BreadcrumbSummary[];
  /** Dedup union of breadcrumb-derived decisions and budget subtask decisions (flat list). */
  decisions: string[];
  /** Same as {@link SessionSummary.decisions}; explicit name for consumers that expect the union. */
  allDecisions: string[];
  /** When an active plan exists, per-subtask view with budget-first decisions. */
  bySubtask?: Record<string, SubtaskRecoverySummary>;
  /** Present when includeRaw is true */
  rawBreadcrumbs?: Record<string, string>;
  activePlan?: ActivePlan;
  planContent?: string;
  currentSubtaskId?: string;
}

const RESERVED_TOP = new Set(["budget", "logs", "attachments", "breadcrumbs"]);

function buildTree(rows: BudgetState["dispatches"]): DispatchNode[] {
  const map = new Map<string, DispatchNode>();
  for (const d of rows) {
    map.set(d.id, {
      id: d.id,
      parent_id: d.parent_id,
      role: d.role,
      tier: d.tier,
      status: d.status,
      started_at: d.started_at,
      ended_at: d.ended_at,
      tokens_in: d.tokens_in,
      tokens_out: d.tokens_out,
      children: [],
    });
  }
  const roots: DispatchNode[] = [];
  for (const node of map.values()) {
    const parent = node.parent_id ? map.get(node.parent_id) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  function sortTree(nodes: DispatchNode[]): void {
    nodes.sort((a, b) => a.started_at.localeCompare(b.started_at));
    for (const n of nodes) sortTree(n.children);
  }
  sortTree(roots);
  return roots;
}

function formatDispatchLine(index: string, node: DispatchNode): string {
  const tier = node.tier === "coordinator" ? "coord" : "exec";
  return `${index} [${tier} ${node.role}] ${node.status}`;
}

function renderChildLines(nodes: DispatchNode[], depthPrefix: string, parentIdx: string): string[] {
  const lines: string[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node === undefined) continue;
    const isLast = i === nodes.length - 1;
    const idx = `${parentIdx}.${String(i + 1)}`;
    const branch = isLast ? "└── " : "├── ";
    lines.push(`${depthPrefix}${branch}${formatDispatchLine(idx, node)}`);
    const nextDepth = depthPrefix + (isLast ? "    " : "│   ");
    lines.push(...renderChildLines(node.children, nextDepth, idx));
  }
  return lines;
}

function renderDispatchTreeMarkdown(roots: DispatchNode[]): string {
  if (roots.length === 0) return "_No dispatches recorded._\n";
  const lines: string[] = [];
  for (let i = 0; i < roots.length; i += 1) {
    const node = roots[i];
    if (node === undefined) continue;
    const idx = String(i + 1).padStart(3, "0");
    lines.push(formatDispatchLine(idx, node));
    lines.push(...renderChildLines(node.children, "", idx));
  }
  return `${lines.join("\n")}\n`;
}

function parseBreadcrumbMeta(body: string): { role?: string; task?: string } {
  const role = /^role:\s*(.+)$/m.exec(body)?.[1]?.trim();
  const task = /^task:\s*(.+)$/m.exec(body)?.[1]?.trim();
  return { role, task };
}

function extractDecisions(body: string): string[] {
  const out: string[] = [];
  for (const line of body.split("\n")) {
    const m = /^\s*decision:\s*(.+)$/i.exec(line);
    if (m?.[1]) out.push(m[1].trim());
  }
  return out;
}

function resolvePlanFilePath(cwd: string, planPath: string): string {
  return isAbsolute(planPath) ? planPath : join(cwd, planPath);
}

function computeCurrentSubtaskId(plan: ActivePlan): string | undefined {
  const inflight = plan.subtasks.find((s) => s.status === "in_flight");
  if (inflight) return inflight.id;
  const pending = plan.subtasks.find((s) => s.status === "pending");
  return pending?.id;
}

async function readBudget(cwd: string, sessionId: string): Promise<BudgetState | null> {
  const p = getBudgetPath(cwd, sessionId);
  try {
    const raw = await readFile(p, "utf8");
    return BudgetStateSchema.parse(JSON.parse(raw));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function reconstruct(
  sessionId: string,
  opts?: { includeRaw?: boolean; cwd?: string },
): Promise<SessionSummary> {
  const cwd = opts?.cwd ?? process.env.PARADIUS_CWD ?? process.cwd();
  const sDir = sessionDir(sessionId, cwd);
  const marker = await readSessionMarker(sDir);
  const done = sessionMarkerIndicatesClosed(marker);

  const budgetState = await readBudget(cwd, sessionId);
  const dispatches = budgetState?.dispatches ?? [];
  const roots = buildTree(dispatches);

  const breadcrumbsDir = join(sDir, "breadcrumbs");
  const crumbFiles: { name: string; mtimeMs: number }[] = [];
  try {
    const names = await readdir(breadcrumbsDir);
    for (const name of names) {
      if (!name.endsWith(".md")) continue;
      const p = join(breadcrumbsDir, name);
      try {
        const st = await stat(p);
        if (st.isFile()) crumbFiles.push({ name, mtimeMs: st.mtimeMs });
      } catch {
        /* skip */
      }
    }
  } catch {
    /* no breadcrumbs */
  }

  crumbFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const lastNFiles = crumbFiles.slice(0, 5);

  const lastN: BreadcrumbSummary[] = [];
  const decisions: string[] = [];
  const rawBreadcrumbs: Record<string, string> = {};

  for (const { name } of lastNFiles) {
    const p = join(breadcrumbsDir, name);
    const body = await readFile(p, "utf8");
    const meta = parseBreadcrumbMeta(body);
    const snippet = body.split("\n").slice(0, 3).join(" ").slice(0, 160);
    lastN.push({
      file: name,
      role: meta.role,
      task: meta.task,
      snippet,
    });
    decisions.push(...extractDecisions(body));
    if (opts?.includeRaw) rawBreadcrumbs[name] = body;
  }

  /* Older crumbs for decisions not in last 5 */
  if (!opts?.includeRaw) {
    try {
      const names = await readdir(breadcrumbsDir);
      for (const name of names) {
        if (!name.endsWith(".md")) continue;
        if (lastNFiles.some((f) => f.name === name)) continue;
        const body = await readFile(join(breadcrumbsDir, name), "utf8");
        decisions.push(...extractDecisions(body));
      }
    } catch {
      /* noop */
    }
  }

  const uniqDecisions = [...new Set(decisions)];

  let bySubtask: Record<string, SubtaskRecoverySummary> | undefined;
  if (budgetState?.active_plan) {
    bySubtask = {};
    for (const st of budgetState.active_plan.subtasks) {
      let subDecisions = [...(st.decisions ?? [])];
      if (subDecisions.length === 0 && st.breadcrumb_path) {
        const crumbName = basename(st.breadcrumb_path.trim());
        try {
          const body = await readFile(join(breadcrumbsDir, crumbName), "utf8");
          subDecisions = extractDecisions(body);
        } catch {
          subDecisions = [];
        }
      }
      bySubtask[st.id] = {
        id: st.id,
        title: st.title,
        status: st.status,
        decisions: subDecisions,
        ...(st.breadcrumb_path ? { breadcrumb_path: st.breadcrumb_path } : {}),
      };
    }
  }

  const fromBudgetSubtasks =
    budgetState?.active_plan?.subtasks.flatMap((s) => s.decisions ?? []) ?? [];
  const allDecisions = [...new Set([...uniqDecisions, ...fromBudgetSubtasks])];

  const crumbOldest = crumbFiles.length
    ? Math.min(...crumbFiles.map((c) => c.mtimeMs))
    : Date.now();
  const startedAt = budgetState?.started_at ?? new Date(crumbOldest).toISOString();
  let lastMs = 0;
  if (budgetState) {
    for (const d of budgetState.dispatches) {
      const t = Date.parse(d.ended_at);
      if (t > lastMs) lastMs = t;
    }
  }
  for (const c of crumbFiles) {
    if (c.mtimeMs > lastMs) lastMs = c.mtimeMs;
  }
  const lastActivity = new Date(lastMs || Date.parse(startedAt) || Date.now()).toISOString();

  const idleMs = Date.now() - lastMs;
  const staleAfterMs = 2 * 60 * 60 * 1000;
  let status: SessionSummary["status"] = "active";
  if (done) status = "completed";
  else if (idleMs > staleAfterMs) status = "stale";

  const tokensIn = budgetState?.tokens_accumulated.input ?? 0;
  const tokensOut = budgetState?.tokens_accumulated.output ?? 0;

  if (!budgetState && crumbFiles.length === 0) {
    throw new Error(`paradius recover: no data for session "${sessionId}" in ${cwd}`);
  }

  const activePlan = budgetState?.active_plan;
  let planContent: string | undefined;
  let currentSubtaskId: string | undefined;
  if (activePlan) {
    currentSubtaskId = computeCurrentSubtaskId(activePlan);
    const absPlan = resolvePlanFilePath(cwd, activePlan.path);
    try {
      planContent = await readFile(absPlan, "utf8");
    } catch {
      planContent = undefined;
    }
  }

  return {
    sessionId,
    startedAt,
    lastActivity,
    status,
    dispatches: roots,
    budget: { tokensIn, tokensOut },
    lastN,
    decisions: allDecisions,
    allDecisions,
    ...(bySubtask && Object.keys(bySubtask).length > 0 ? { bySubtask } : {}),
    ...(activePlan ? { activePlan, currentSubtaskId } : {}),
    ...(planContent !== undefined ? { planContent } : {}),
    ...(opts?.includeRaw ? { rawBreadcrumbs } : {}),
  };
}

export function formatSessionMarkdown(summary: SessionSummary): string {
  const lastAct = new Date(summary.lastActivity);
  const idleMin = Math.round((Date.now() - lastAct.getTime()) / 60000);
  const idleNote = summary.status === "stale" ? ` (stale, ~${String(idleMin)}m ago)` : "";

  const lines = [
    `# Session ${summary.sessionId}`,
    "",
    `Started: ${summary.startedAt.replace("T", " ").replace(/\.\d{3}Z$/, " UTC")}`,
    `Last activity: ${summary.lastActivity.replace("T", " ").replace(/\.\d{3}Z$/, " UTC")}${idleNote}`,
    "",
    "## Dispatch tree",
    "",
    renderDispatchTreeMarkdown(summary.dispatches).trimEnd(),
    "",
  ];

  if (summary.activePlan) {
    const cur = summary.currentSubtaskId !== undefined ? summary.currentSubtaskId : "all done";
    lines.push(
      "## Active plan",
      "",
      `**Path**: \`${summary.activePlan.path}\``,
      `**Current subtask**: ${cur}`,
      "",
      "| id | title | status |",
      "|---|---|---|",
    );
    for (const st of summary.activePlan.subtasks) {
      lines.push(`| ${st.id} | ${st.title} | ${st.status} |`);
    }
    lines.push("", "## Plan content", "", summary.planContent ?? "_plan.md not found_", "");
  }

  lines.push(
    "## Budget",
    "",
    `tokens_in: ${summary.budget.tokensIn.toLocaleString("en-US")} | tokens_out: ${summary.budget.tokensOut.toLocaleString("en-US")}`,
    "",
    "## Key decisions",
    "",
  );

  if (summary.decisions.length === 0) {
    lines.push("_None extracted (search for `decision:` lines in breadcrumbs)._");
  } else {
    for (const d of summary.decisions) {
      lines.push(`- ${d}`);
    }
  }

  lines.push("", "## Last 5 breadcrumbs", "");
  if (summary.lastN.length === 0) {
    lines.push("_No breadcrumb files._");
  } else {
    for (const b of summary.lastN) {
      const head = [b.role && `role=${b.role}`, b.task && `task=${b.task}`]
        .filter(Boolean)
        .join(", ");
      lines.push(`- **${b.file}**${head ? ` (${head})` : ""}: ${b.snippet}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

const STALE_SESSION_MS = 5 * 60 * 1000;
const DISRUPTED_STATUSES = new Set(["running", "fail", "trunc"]);

export type IncompleteKind = "disrupted" | "plan-incomplete" | "unclosed";

export interface IncompleteReport {
  sessionId: string;
  kind: IncompleteKind;
  idle_ms: number;
  suspect?: boolean;
  pending_subtasks?: string[];
  marker_kind?: "absent" | "corrupt";
}

function collectPendingSubtasks(plan: BudgetState["active_plan"]): string[] {
  if (!plan || !Array.isArray(plan.subtasks)) return [];
  return plan.subtasks.filter((s) => s.status !== "done" && s.status !== "failed").map((s) => s.id);
}

async function computeLatestActivityMs(
  sessionPath: string,
  budgetState: BudgetState,
  dirStat: Stats,
): Promise<{ latest: number; suspect: boolean }> {
  let latest = 0;
  for (const d of budgetState.dispatches) {
    const t = Date.parse(d.ended_at);
    if (Number.isFinite(t) && t > latest) latest = t;
  }
  const bcDir = join(sessionPath, "breadcrumbs");
  try {
    const bcNames = await readdir(bcDir);
    for (const f of bcNames) {
      if (!f.endsWith(".md")) continue;
      try {
        const stf = await stat(join(bcDir, f));
        if (stf.mtimeMs > latest) latest = stf.mtimeMs;
      } catch {
        /* skip */
      }
    }
  } catch {
    /* no breadcrumbs dir */
  }
  let suspect = false;
  if (latest === 0) {
    latest = dirStat.mtimeMs;
    if (latest === 0) suspect = true;
  }
  return { latest, suspect };
}

function markerKindForReport(
  kind: "absent" | "corrupt" | "structured",
): "absent" | "corrupt" | undefined {
  if (kind === "absent" || kind === "corrupt") return kind;
  return undefined;
}

/**
 * Surface sessions that likely need recovery attention (disrupted dispatches,
 * pending plan subtasks, or all-ok sessions missing a proper `.session.done`).
 */
export async function detectIncompleteSessions(
  cwd: string,
  opts?: { staleAfterMs?: number; currentSessionId?: string },
): Promise<IncompleteReport[]> {
  const staleAfter = opts?.staleAfterMs ?? STALE_SESSION_MS;
  const base = join(cwd, ".cursor-session");
  let names: string[];
  try {
    names = await readdir(base);
  } catch {
    return [];
  }

  const results: IncompleteReport[] = [];
  const now = Date.now();

  for (const name of names) {
    if (RESERVED_TOP.has(name)) continue;
    if (!isValidSessionId(name)) continue;
    if (opts?.currentSessionId && name === opts.currentSessionId) continue;

    const sessionPath = join(base, name);
    let st: Stats;
    try {
      st = await stat(sessionPath);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;

    const marker = await readSessionMarker(sessionPath);
    if (sessionMarkerIndicatesClosed(marker)) continue;

    const budgetState = await readBudget(cwd, name);
    if (!budgetState) continue;
    if (budgetState.dispatches.length === 0 && !budgetState.active_plan) continue;

    const hasDisrupted = budgetState.dispatches.some((d) => DISRUPTED_STATUSES.has(d.status));
    const planPending = collectPendingSubtasks(budgetState.active_plan);
    const { latest, suspect: latestSuspect } = await computeLatestActivityMs(
      sessionPath,
      budgetState,
      st,
    );
    const idle = now - latest;
    const mk = markerKindForReport(marker.kind);

    if (marker.kind === "corrupt" && idle >= staleAfter) {
      results.push({
        sessionId: name,
        kind: "unclosed",
        idle_ms: idle,
        suspect: true,
        marker_kind: "corrupt",
      });
      continue;
    }

    if (hasDisrupted && idle >= staleAfter) {
      results.push({
        sessionId: name,
        kind: "disrupted",
        idle_ms: idle,
        suspect: latestSuspect || undefined,
        marker_kind: mk,
      });
      continue;
    }

    if (planPending.length > 0 && idle >= staleAfter) {
      results.push({
        sessionId: name,
        kind: "plan-incomplete",
        idle_ms: idle,
        pending_subtasks: planPending,
        suspect: latestSuspect || undefined,
        marker_kind: mk,
      });
      continue;
    }

    if (!hasDisrupted && planPending.length === 0 && idle >= staleAfter) {
      results.push({
        sessionId: name,
        kind: "unclosed",
        idle_ms: idle,
        suspect: latestSuspect || undefined,
        marker_kind: mk,
      });
    }
  }

  return results;
}
