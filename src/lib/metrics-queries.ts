import { createReadStream } from "node:fs";
import { access, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";

import { getBudgetPath } from "../config/budget.js";
import { resolveRole } from "../config/roles/index.js";

export interface ParadiusNdjsonRow {
  ts: string;
  event: string;
  [key: string]: unknown;
}

function logsDir(cwd: string): string {
  return join(cwd, ".cursor-session", "logs");
}

/** Sorted oldest → newest: gz by date in name, then current ndjson. */
export async function listNdjsonSources(cwd: string): Promise<{ path: string; gzip: boolean }[]> {
  const dir = logsDir(cwd);
  let gz: string[] = [];
  try {
    gz = (await readdir(dir))
      .filter((f) => f.startsWith("paradius.ndjson.") && f.endsWith(".gz"))
      .sort((a, b) => {
        const da = a.match(/(\d{4}-\d{2}-\d{2})\.gz$/)?.[1] ?? "";
        const db = b.match(/(\d{4}-\d{2}-\d{2})\.gz$/)?.[1] ?? "";
        return da.localeCompare(db);
      });
  } catch {
    return [{ path: join(dir, "paradius.ndjson"), gzip: false }];
  }
  const out: { path: string; gzip: boolean }[] = gz.map((f) => ({
    path: join(dir, f),
    gzip: true,
  }));
  out.push({ path: join(dir, "paradius.ndjson"), gzip: false });
  return out;
}

async function* iterateNdjsonFile(
  path: string,
  gzip: boolean,
): AsyncGenerator<ParadiusNdjsonRow, void, undefined> {
  const stream = createReadStream(path);
  const input = gzip ? stream.pipe(createGunzip()) : stream;
  const rl = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
  try {
    for await (const line of rl) {
      const t = line.trim();
      if (!t) continue;
      try {
        yield JSON.parse(t) as ParadiusNdjsonRow;
      } catch {
        /* skip bad line */
      }
    }
  } finally {
    rl.close();
  }
}

/** All log rows in chronological order (oldest first). */
export async function* iterateAllNdjson(
  cwd: string,
): AsyncGenerator<ParadiusNdjsonRow, void, undefined> {
  const sources = await listNdjsonSources(cwd);
  for (const s of sources) {
    try {
      for await (const row of iterateNdjsonFile(s.path, s.gzip)) {
        yield row;
      }
    } catch {
      /* missing file */
    }
  }
}

export interface SessionSummary {
  sessionId: string;
  profile?: string;
  started?: string;
  lastTs?: string;
  dispatchStarts: number;
  dispatchCoord: number;
  dispatchExec: number;
  tokensIn: number;
  tokensOut: number;
  /** Dispatches used / cap, as percentage (0-100+). Populated from budget file when available. */
  budgetUsedPct?: number;
  /** Token accumulation vs token warning cap, as percentage (0-100+). */
  tokensUsedPct?: number;
  roleCounts: Map<string, { ok: number; retry?: number }>;
  truncCoord: number;
  truncExec: number;
  shellDenies: { cmd: string }[];
}

interface BudgetFileShape {
  dispatches_count?: number;
  tokens_accumulated?: { input?: number; output?: number; cacheRead?: number };
  caps?: { max_dispatches_session?: number; max_tokens_warning?: number };
}

async function readBudgetPct(
  cwd: string,
  sessionId: string,
): Promise<{ dispatches?: number; tokens?: number }> {
  const path = join(cwd, ".cursor-session", "budget", `${sessionId}.json`);
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as BudgetFileShape;
    const out: { dispatches?: number; tokens?: number } = {};
    const used = Number(parsed.dispatches_count ?? 0);
    const cap = Number(parsed.caps?.max_dispatches_session ?? 0);
    if (cap > 0) out.dispatches = Math.round((used / cap) * 100);
    const tIn = Number(parsed.tokens_accumulated?.input ?? 0);
    const tOut = Number(parsed.tokens_accumulated?.output ?? 0);
    const tCache = Number(parsed.tokens_accumulated?.cacheRead ?? 0);
    const tTotal = tIn + tOut + tCache;
    const tCap = Number(parsed.caps?.max_tokens_warning ?? 0);
    if (tCap > 0) out.tokens = Math.round((tTotal / tCap) * 100);
    return out;
  } catch {
    return {};
  }
}

function tierOf(row: ParadiusNdjsonRow): "coordinator" | "executor" | undefined {
  const t = row.tier;
  if (t === "coordinator" || t === "executor") return t;
  return undefined;
}

export async function buildSessionSummary(
  cwd: string,
  sessionId: string,
): Promise<SessionSummary | null> {
  const summary: SessionSummary = {
    sessionId,
    dispatchStarts: 0,
    dispatchCoord: 0,
    dispatchExec: 0,
    tokensIn: 0,
    tokensOut: 0,
    roleCounts: new Map(),
    truncCoord: 0,
    truncExec: 0,
    shellDenies: [],
  };
  let found = false;
  for await (const row of iterateAllNdjson(cwd)) {
    if (row.sessionId !== sessionId) continue;
    found = true;
    if (!summary.lastTs || (row.ts && row.ts > summary.lastTs)) summary.lastTs = row.ts as string;
    if (row.event === "hook.sessionStart") {
      summary.profile = row.profile as string | undefined;
      summary.started = row.ts as string;
    }
    if (row.event === "mcp.dispatch.start") {
      summary.dispatchStarts += 1;
      const te = tierOf(row);
      if (te === "coordinator") summary.dispatchCoord += 1;
      if (te === "executor") summary.dispatchExec += 1;
    }
    if (row.event === "mcp.dispatch.end") {
      summary.tokensIn += Number(row.tokensIn ?? 0);
      summary.tokensOut += Number(row.tokensOut ?? 0);
      const role = String(row.role ?? "unknown");
      const st = String(row.status ?? "");
      const cur = summary.roleCounts.get(role) ?? { ok: 0 };
      if (st === "ok") cur.ok += 1;
      summary.roleCounts.set(role, cur);
    }
    if (row.event === "hook.afterMcpDispatch") {
      const dec = row.decision;
      const tier = tierOf(row) ?? (row.tier as string | undefined);
      if (dec === "token-cap-warn" || dec === "trunc") {
        if (tier === "coordinator") summary.truncCoord += 1;
        else summary.truncExec += 1;
      }
    }
    if (row.event === "hook.beforeShellMutatorDeny" && row.decision === "deny") {
      summary.shellDenies.push({ cmd: String(row.cmd ?? "").slice(0, 120) });
    }
  }
  if (!found) return null;
  const pct = await readBudgetPct(cwd, sessionId);
  if (pct.dispatches !== undefined) summary.budgetUsedPct = pct.dispatches;
  if (pct.tokens !== undefined) summary.tokensUsedPct = pct.tokens;
  return summary;
}

export async function latestSessionId(cwd: string): Promise<string | null> {
  let last: string | null = null;
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId === "string") last = row.sessionId;
  }
  return last;
}

export interface RoleUsage {
  role: string;
  count: number;
  ok: number;
}

/** Top roles by dispatch count in the last `sessionLimit` distinct sessions (most recent first). */
export async function topRoles(cwd: string, sessionLimit: number): Promise<RoleUsage[]> {
  const sessionOrder: string[] = [];
  const seen = new Set<string>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId !== "string") continue;
    if (!seen.has(row.sessionId)) {
      seen.add(row.sessionId);
      sessionOrder.push(row.sessionId);
    }
  }
  const recent = new Set(sessionOrder.slice(-sessionLimit));
  const counts = new Map<string, { n: number; ok: number }>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId !== "string" || !recent.has(row.sessionId)) continue;
    if (row.event === "mcp.dispatch.start") {
      const role = String(row.role ?? "unknown");
      const c = counts.get(role) ?? { n: 0, ok: 0 };
      c.n += 1;
      counts.set(role, c);
    }
    if (row.event === "mcp.dispatch.end" && row.status === "ok") {
      const role = String(row.role ?? "unknown");
      const c = counts.get(role) ?? { n: 0, ok: 0 };
      c.ok += 1;
      counts.set(role, c);
    }
  }
  return [...counts.entries()]
    .map(([role, v]) => ({ role, count: v.n, ok: v.ok }))
    .sort((a, b) => b.count - a.count);
}

export interface HookDenyStat {
  hook: string;
  deny: number;
  warn: number;
}

export async function hookDenyStats(cwd: string, sessionLimit: number): Promise<HookDenyStat[]> {
  const sessionOrder: string[] = [];
  const seen = new Set<string>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId !== "string") continue;
    if (!seen.has(row.sessionId)) {
      seen.add(row.sessionId);
      sessionOrder.push(row.sessionId);
    }
  }
  const recent = new Set(sessionOrder.slice(-sessionLimit));
  const stats = new Map<string, { deny: number; warn: number }>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId !== "string" || !recent.has(row.sessionId)) continue;
    if (typeof row.event !== "string" || !row.event.startsWith("hook.")) continue;
    const dec = row.decision;
    if (dec !== "deny" && dec !== "warn") continue;
    const h = row.event.replace(/^hook\./, "");
    const s = stats.get(h) ?? { deny: 0, warn: 0 };
    if (dec === "deny") s.deny += 1;
    if (dec === "warn") s.warn += 1;
    stats.set(h, s);
  }
  return [...stats.entries()]
    .map(([hook, v]) => ({ hook, ...v }))
    .sort((a, b) => b.deny + b.warn - (a.deny + a.warn));
}

export interface DispatchNode {
  dispatchId: string;
  role: string;
  tier: string;
  durationMs: number;
  tokensOut: number;
  status: string;
  children: DispatchNode[];
}

export interface TruncationStat {
  tier: string;
  count: number;
}

export async function truncationByTier(
  cwd: string,
  sessionLimit: number,
): Promise<TruncationStat[]> {
  const sessionOrder: string[] = [];
  const seen = new Set<string>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId !== "string") continue;
    if (!seen.has(row.sessionId)) {
      seen.add(row.sessionId);
      sessionOrder.push(row.sessionId);
    }
  }
  const recent = new Set(sessionOrder.slice(-sessionLimit));
  const tiers = new Map<string, number>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (typeof row.sessionId !== "string" || !recent.has(row.sessionId)) continue;
    if (row.event !== "hook.afterMcpDispatch" && row.event !== "hook.after-mcp-dispatch") continue;
    if (row.decision !== "token-cap-warn") continue;
    const t = String(row.tier ?? "unknown");
    tiers.set(t, (tiers.get(t) ?? 0) + 1);
  }
  return [...tiers.entries()].map(([tier, count]) => ({ tier, count }));
}

/** Build parent map from mcp.dispatch.start/end in one pass. */
export async function buildDispatchTree(cwd: string, rootId: string): Promise<DispatchNode | null> {
  const nodes = new Map<
    string,
    {
      role: string;
      tier: string;
      parentId: string | null;
      durationMs: number;
      tokensOut: number;
      status: string;
    }
  >();
  for await (const row of iterateAllNdjson(cwd)) {
    if (row.event === "mcp.dispatch.start" && row.dispatchId) {
      const id = String(row.dispatchId);
      nodes.set(id, {
        role: String(row.role ?? "?"),
        tier: String(row.tier ?? "?"),
        parentId: row.parentId == null ? null : String(row.parentId),
        durationMs: 0,
        tokensOut: 0,
        status: "?",
      });
    }
    if (row.event === "mcp.dispatch.end" && row.dispatchId) {
      const id = String(row.dispatchId);
      const n = nodes.get(id);
      if (n) {
        n.durationMs = Number(row.durationMs ?? 0);
        n.tokensOut = Number(row.tokensOut ?? 0);
        n.status = String(row.status ?? "?");
      }
    }
  }
  if (!nodes.has(rootId)) return null;

  function build(id: string): DispatchNode {
    const n = nodes.get(id);
    if (!n) {
      throw new Error(`buildDispatchTree: missing node ${id}`);
    }
    const children: DispatchNode[] = [];
    for (const [cid, meta] of nodes) {
      if (meta.parentId === id) children.push(build(cid));
    }
    return {
      dispatchId: id,
      role: n.role,
      tier: n.tier,
      durationMs: n.durationMs,
      tokensOut: n.tokensOut,
      status: n.status,
      children,
    };
  }
  return build(rootId);
}

const FIVE_MIN_MS = 5 * 60 * 1000;

function isoDayPrefix(ts: string): string {
  return ts.slice(0, 10);
}

function inDateRange(ts: string, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  const day = isoDayPrefix(ts);
  if (from && day < from.slice(0, 10)) return false;
  if (to && day > to.slice(0, 10)) return false;
  return true;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function sessionHasDoneMarker(cwd: string, sessionId: string): Promise<boolean> {
  const p = join(cwd, ".cursor-session", sessionId, ".session.done");
  return pathExists(p);
}

async function sessionHasPlanFile(cwd: string, sessionId: string): Promise<boolean> {
  const p = join(cwd, ".cursor-session", sessionId, "plan.md");
  return pathExists(p);
}

function percentileMs(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const n = sorted.length;
  const idx = Math.min(n - 1, Math.floor(n * p));
  return sorted[idx] ?? 0;
}

export interface SessionListItem {
  sessionId: string;
  profile?: string;
  started?: string;
  endedAt?: string;
  lastTs?: string;
  dispatchCount: number;
  rolesUsed: string[];
  modelsUsed: string[];
  finalStatus: "done" | "running" | "disrupted";
  totalTokensOut: number;
  hasPlan: boolean;
}

export interface ListSessionsOpts {
  from?: string;
  to?: string;
  status?: "done" | "running" | "disrupted";
  profile?: string;
  limit?: number;
  offset?: number;
}

interface SessionAgg {
  sessionId: string;
  profile?: string;
  started?: string;
  lastTs?: string;
  dispatchCount: number;
  rolesUsed: Set<string>;
  modelsUsed: Set<string>;
  totalTokensOut: number;
  hasBadEndStatus: boolean;
}

function computeSessionStatus(
  agg: SessionAgg,
  hasDone: boolean,
  nowMs: number,
): "done" | "running" | "disrupted" {
  if (hasDone) return "done";
  if (agg.hasBadEndStatus) return "disrupted";
  const last = agg.lastTs ? Date.parse(agg.lastTs) : Number.NaN;
  if (!Number.isNaN(last) && nowMs - last < FIVE_MIN_MS) return "running";
  return "disrupted";
}

export async function listSessions(
  cwd: string,
  opts?: ListSessionsOpts,
): Promise<{ items: SessionListItem[]; total: number }> {
  const nowMs = Date.now();
  const aggs = new Map<string, SessionAgg>();
  for await (const row of iterateAllNdjson(cwd)) {
    const sid = typeof row.sessionId === "string" ? row.sessionId : null;
    if (!sid) continue;
    let a = aggs.get(sid);
    if (!a) {
      a = {
        sessionId: sid,
        dispatchCount: 0,
        rolesUsed: new Set(),
        modelsUsed: new Set(),
        totalTokensOut: 0,
        hasBadEndStatus: false,
      };
      aggs.set(sid, a);
    }
    const ts = String(row.ts ?? "");
    if (ts && (!a.lastTs || ts > a.lastTs)) a.lastTs = ts;
    if (row.event === "hook.sessionStart") {
      a.profile = row.profile as string | undefined;
      if (!a.started) a.started = ts;
    }
    if (row.event === "mcp.dispatch.start") {
      a.dispatchCount += 1;
      if (!a.started) a.started = ts;
      a.rolesUsed.add(String(row.role ?? "unknown"));
      if (row.model != null) a.modelsUsed.add(String(row.model));
    }
    if (row.event === "mcp.dispatch.end") {
      a.totalTokensOut += Number(row.tokensOut ?? 0);
      const st = String(row.status ?? "");
      if (st === "fail" || st === "trunc" || st === "running") a.hasBadEndStatus = true;
    }
  }

  const itemsPre: SessionListItem[] = [];
  for (const a of aggs.values()) {
    const hasDone = await sessionHasDoneMarker(cwd, a.sessionId);
    const hasPlan = await sessionHasPlanFile(cwd, a.sessionId);
    const finalStatus = computeSessionStatus(a, hasDone, nowMs);
    const started = a.started;
    if (opts?.from || opts?.to) {
      if (!started || !inDateRange(started, opts.from, opts.to)) continue;
    }
    if (opts?.profile && a.profile !== opts.profile) continue;
    if (opts?.status && finalStatus !== opts.status) continue;
    itemsPre.push({
      sessionId: a.sessionId,
      profile: a.profile,
      started,
      lastTs: a.lastTs,
      dispatchCount: a.dispatchCount,
      rolesUsed: [...a.rolesUsed].sort(),
      modelsUsed: [...a.modelsUsed].sort(),
      finalStatus,
      totalTokensOut: a.totalTokensOut,
      hasPlan,
    });
  }
  itemsPre.sort((x, y) => {
    const lx = x.lastTs ?? "";
    const ly = y.lastTs ?? "";
    return ly.localeCompare(lx);
  });
  const total = itemsPre.length;
  const limit = opts?.limit ?? 50;
  const offset = opts?.offset ?? 0;
  const items = itemsPre.slice(offset, offset + limit);
  return { items, total };
}

export interface BreadcrumbEntry {
  path: string;
  dispatchId: string;
  role: string;
  ts: string;
  subtaskId?: string;
  decisions: string[];
  bodyMd: string;
}

export interface SessionDetail {
  summary: SessionSummary;
  status: "done" | "running" | "disrupted";
  tree: DispatchNode[];
  breadcrumbs: BreadcrumbEntry[];
  plan?: { path: string; content: string; activePlan?: unknown };
  budget?: unknown;
}

function parseBreadcrumbMarkdown(relPath: string, raw: string): BreadcrumbEntry {
  const lines = raw.split(/\r?\n/);
  const decisions: string[] = [];
  const header = new Map<string, string>();
  let i = 0;
  for (; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const mDec = /^decision:\s*(.+)$/.exec(line);
    if (mDec) {
      decisions.push(mDec[1].trim());
      continue;
    }
    const m = /^([\w.]+):\s*(.*)$/.exec(line);
    if (m) header.set(m[1], m[2]);
    else if (line.trim() === "") break;
  }
  const bodyMd = lines.slice(i).join("\n").trim();
  return {
    path: relPath,
    dispatchId: header.get("dispatchId") ?? "",
    role: header.get("role") ?? "",
    ts: header.get("ts") ?? "",
    subtaskId: header.get("subtaskId"),
    decisions,
    bodyMd,
  };
}

export async function sessionDetail(cwd: string, sessionId: string): Promise<SessionDetail | null> {
  const summary = await buildSessionSummary(cwd, sessionId);
  if (!summary) return null;
  const hasDone = await sessionHasDoneMarker(cwd, sessionId);
  const agg: SessionAgg = {
    sessionId,
    dispatchCount: summary.dispatchStarts,
    rolesUsed: new Set(summary.roleCounts.keys()),
    modelsUsed: new Set(),
    totalTokensOut: summary.tokensOut,
    hasBadEndStatus: false,
    lastTs: summary.lastTs,
    started: summary.started,
    profile: summary.profile,
  };
  for await (const row of iterateAllNdjson(cwd)) {
    if (row.sessionId !== sessionId) continue;
    if (row.event === "mcp.dispatch.end") {
      const st = String(row.status ?? "");
      if (st === "fail" || st === "trunc" || st === "running") agg.hasBadEndStatus = true;
    }
    if (row.event === "mcp.dispatch.start" && row.model != null) {
      agg.modelsUsed.add(String(row.model));
    }
  }
  const status = computeSessionStatus(agg, hasDone, Date.now());

  const rootIds = new Set<string>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (row.sessionId !== sessionId) continue;
    if (row.event === "mcp.dispatch.start" && row.dispatchId) {
      const id = String(row.dispatchId);
      if (row.parentId == null) rootIds.add(id);
    }
  }
  const tree: DispatchNode[] = [];
  for (const rid of rootIds) {
    const t = await buildDispatchTree(cwd, rid);
    if (t) tree.push(t);
  }

  const crumbsDir = join(cwd, ".cursor-session", sessionId, "breadcrumbs");
  const breadcrumbs: BreadcrumbEntry[] = [];
  try {
    const names = (await readdir(crumbsDir)).filter((f) => f.endsWith(".md")).sort();
    for (const name of names) {
      const full = join(crumbsDir, name);
      const raw = await readFile(full, "utf8");
      breadcrumbs.push(parseBreadcrumbMarkdown(name, raw));
    }
  } catch {
    /* no dir */
  }

  let plan: SessionDetail["plan"];
  const planPath = join(cwd, ".cursor-session", sessionId, "plan.md");
  try {
    const content = await readFile(planPath, "utf8");
    plan = { path: planPath, content };
  } catch {
    plan = undefined;
  }

  let budget: unknown;
  let activePlan: unknown | undefined;
  try {
    const bRaw = await readFile(getBudgetPath(cwd, sessionId), "utf8");
    budget = JSON.parse(bRaw) as unknown;
    if (budget && typeof budget === "object" && "active_plan" in budget) {
      activePlan = (budget as { active_plan?: unknown }).active_plan;
    }
  } catch {
    budget = undefined;
  }
  if (activePlan !== undefined) {
    if (plan) plan.activePlan = activePlan;
    else plan = { path: planPath, content: "", activePlan };
  }

  return { summary, status, tree, breadcrumbs, plan, budget };
}

export interface RoleStats {
  role: string;
  tier?: string;
  count: number;
  models: Record<string, number>;
  p50Ms: number;
  p95Ms: number;
  failRate: number;
  truncRate: number;
  totalTokensIn: number;
  totalTokensOut: number;
}

export async function rolesStats(
  cwd: string,
  opts?: { from?: string; to?: string },
): Promise<RoleStats[]> {
  const starts = new Map<string, { role: string; model?: string; ts: string }>();
  type EndAgg = {
    role: string;
    durations: number[];
    fail: number;
    trunc: number;
    models: Record<string, number>;
    totalTokensIn: number;
    totalTokensOut: number;
  };
  const byRole = new Map<string, EndAgg>();
  for await (const row of iterateAllNdjson(cwd)) {
    if (row.event === "mcp.dispatch.start" && row.dispatchId) {
      starts.set(String(row.dispatchId), {
        role: String(row.role ?? "unknown"),
        model: row.model != null ? String(row.model) : undefined,
        ts: String(row.ts ?? ""),
      });
    }
    if (row.event === "mcp.dispatch.end" && row.dispatchId) {
      const id = String(row.dispatchId);
      const st = String(row.status ?? "");
      const ts = String(row.ts ?? "");
      if (!inDateRange(ts, opts?.from, opts?.to)) continue;
      const meta = starts.get(id);
      const role = meta?.role ?? String(row.role ?? "unknown");
      const model = meta?.model ?? (row.model != null ? String(row.model) : "unknown");
      let agg = byRole.get(role);
      if (!agg) {
        agg = {
          role,
          durations: [],
          fail: 0,
          trunc: 0,
          models: {},
          totalTokensIn: 0,
          totalTokensOut: 0,
        };
        byRole.set(role, agg);
      }
      agg.durations.push(Number(row.durationMs ?? 0));
      agg.totalTokensIn += Number(row.tokensIn ?? 0);
      agg.totalTokensOut += Number(row.tokensOut ?? 0);
      agg.models[model] = (agg.models[model] ?? 0) + 1;
      if (st === "fail") agg.fail += 1;
      if (st === "trunc") agg.trunc += 1;
    }
  }
  const out: RoleStats[] = [];
  for (const [role, agg] of byRole) {
    const sorted = [...agg.durations].sort((a, b) => a - b);
    const count = sorted.length;
    const p50Ms = percentileMs(sorted, 0.5);
    const p95Ms = percentileMs(sorted, 0.95);
    const failRate = count ? Math.round((agg.fail / count) * 100) / 100 : 0;
    const truncRate = count ? Math.round((agg.trunc / count) * 100) / 100 : 0;
    let tier: string | undefined;
    try {
      tier = resolveRole(role).tier;
    } catch {
      tier = undefined;
    }
    out.push({
      role,
      tier,
      count,
      models: agg.models,
      p50Ms,
      p95Ms,
      failRate,
      truncRate,
      totalTokensIn: agg.totalTokensIn,
      totalTokensOut: agg.totalTokensOut,
    });
  }
  out.sort((a, b) => b.count - a.count);
  return out;
}

export interface HookStat {
  hook: string;
  decision: string;
  count: number;
  samples: Array<{ ts: string; sessionId?: string; tool?: string; cmd?: string }>;
}

export async function hookStats(
  cwd: string,
  opts?: { from?: string; to?: string; sampleLimit?: number },
): Promise<HookStat[]> {
  const sampleLimit = opts?.sampleLimit ?? 5;
  const keyTo = new Map<
    string,
    { hook: string; decision: string; count: number; samples: HookStat["samples"] }
  >();
  for await (const row of iterateAllNdjson(cwd)) {
    const ev = String(row.event ?? "");
    if (!ev.startsWith("hook.")) continue;
    if (row.decision == null || row.decision === "") continue;
    const ts = String(row.ts ?? "");
    if (!inDateRange(ts, opts?.from, opts?.to)) continue;
    const decision = String(row.decision);
    const key = `${ev}\0${decision}`;
    let e = keyTo.get(key);
    if (!e) {
      e = { hook: ev, decision, count: 0, samples: [] };
      keyTo.set(key, e);
    }
    e.count += 1;
    if (e.samples.length < sampleLimit) {
      e.samples.push({
        ts,
        sessionId: typeof row.sessionId === "string" ? row.sessionId : undefined,
        tool: row.tool != null ? String(row.tool) : undefined,
        cmd: row.cmd != null ? String(row.cmd).slice(0, 120) : undefined,
      });
    }
  }
  return [...keyTo.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ hook, decision, count, samples }) => ({ hook, decision, count, samples }));
}

export interface TruncationItem {
  dispatchId: string;
  sessionId?: string;
  role: string;
  tier?: string;
  ts: string;
  tokensOut: number;
  durationMs: number;
}

export async function truncations(
  cwd: string,
  opts?: { from?: string; to?: string; limit?: number },
): Promise<TruncationItem[]> {
  const limit = opts?.limit ?? 100;
  const starts = new Map<string, { role: string; tier?: string; sessionId?: string }>();
  const items: TruncationItem[] = [];
  for await (const row of iterateAllNdjson(cwd)) {
    if (row.event === "mcp.dispatch.start" && row.dispatchId) {
      starts.set(String(row.dispatchId), {
        role: String(row.role ?? "unknown"),
        tier: row.tier != null ? String(row.tier) : undefined,
        sessionId: typeof row.sessionId === "string" ? row.sessionId : undefined,
      });
    }
    if (row.event === "mcp.dispatch.end" && row.dispatchId && row.status === "trunc") {
      const id = String(row.dispatchId);
      const ts = String(row.ts ?? "");
      if (!inDateRange(ts, opts?.from, opts?.to)) continue;
      const m = starts.get(id);
      items.push({
        dispatchId: id,
        sessionId: typeof row.sessionId === "string" ? row.sessionId : m?.sessionId,
        role: m?.role ?? String(row.role ?? "unknown"),
        tier: m?.tier ?? (row.tier != null ? String(row.tier) : undefined),
        ts,
        tokensOut: Number(row.tokensOut ?? 0),
        durationMs: Number(row.durationMs ?? 0),
      });
    }
  }
  items.sort((a, b) => b.ts.localeCompare(a.ts));
  return items.slice(0, limit);
}

export interface OverviewKpis {
  totals: { sessions: number; dispatches: number; tokensOut: number };
  today: { dispatches: number; denies: number; truncations: number };
  topRoles: Array<{ role: string; count: number }>;
  topModels: Array<{ model: string; count: number }>;
  last7Days: Array<{ day: string; dispatches: number }>;
}

export async function overviewKpis(cwd: string): Promise<OverviewKpis> {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const sessions = new Set<string>();
  let dispatches = 0;
  let tokensOut = 0;
  let todayDispatches = 0;
  let todayDenies = 0;
  let todayTruncations = 0;
  const roleCounts = new Map<string, number>();
  const modelCounts = new Map<string, number>();
  const dayDispatches = new Map<string, number>();

  for await (const row of iterateAllNdjson(cwd)) {
    const ts = String(row.ts ?? "");
    const day = ts.slice(0, 10);
    if (typeof row.sessionId === "string") sessions.add(row.sessionId);
    if (row.event === "mcp.dispatch.start") {
      dispatches += 1;
      if (day === todayUtc) todayDispatches += 1;
      const role = String(row.role ?? "unknown");
      roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
      if (row.model != null) {
        const m = String(row.model);
        modelCounts.set(m, (modelCounts.get(m) ?? 0) + 1);
      }
      if (day.length === 10) dayDispatches.set(day, (dayDispatches.get(day) ?? 0) + 1);
    }
    if (row.event === "mcp.dispatch.end") {
      tokensOut += Number(row.tokensOut ?? 0);
      if (day === todayUtc && row.status === "trunc") todayTruncations += 1;
    }
    const ev = String(row.event ?? "");
    if (ev.startsWith("hook.") && row.decision === "deny" && day === todayUtc) {
      todayDenies += 1;
    }
  }

  const topRoles = [...roleCounts.entries()]
    .map(([role, count]) => ({ role, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topModels = [...modelCounts.entries()]
    .map(([model, count]) => ({ model, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const last7Days: Array<{ day: string; dispatches: number }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    last7Days.push({ day: key, dispatches: dayDispatches.get(key) ?? 0 });
  }

  return {
    totals: { sessions: sessions.size, dispatches, tokensOut },
    today: {
      dispatches: todayDispatches,
      denies: todayDenies,
      truncations: todayTruncations,
    },
    topRoles,
    topModels,
    last7Days,
  };
}
