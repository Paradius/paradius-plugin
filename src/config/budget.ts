import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "../lib/atomic-write.js";
import { type FileLockOptions, withFileLock } from "../lib/file-lock.js";
import { ROLES } from "./roles/index.js";

/** Budget file may see many concurrent readers/writers; allow more retries than default file-lock. */
export const BUDGET_FILE_LOCK_OPTIONS: FileLockOptions = { maxAttempts: 200, retryMs: 20 };

/**
 * Global per-session dispatch cap. Intentionally generous because the model-
 * aware per-role caps below are the real throttle. Composer roles are cheap
 * and should not be gated here; Sonnet roles are the ones we actually want to
 * keep in check, and they carry their own lower cap.
 */
export const DEFAULT_MAX_DISPATCHES = 80;
export const DEFAULT_MAX_TOKENS_WARNING = 500_000;

/**
 * Default per-role dispatch cap when the role config doesn't declare one.
 * Keyed by the role's conceptual model alias. Composer is the cheap tier
 * (pica-código) so we let it run wide; Sonnet is the thinking tier so we
 * keep it modest to avoid runaway cost. Explicit `max_dispatches_per_session`
 * on a role always wins.
 */
export const MODEL_DEFAULT_ROLE_CAP: Record<string, number> = {
  COMPOSER: 50,
  SONNET: 15,
  SONNET_LIGHT: 15,
  FALLBACK: 50,
};

/**
 * Compute the effective per-role cap for a role config. Returns `undefined`
 * when no cap applies (unknown model + no explicit cap) — callers treat that
 * as "unbounded at the role level, session cap still applies."
 */
export function effectiveRoleCap(
  roleConfig: { max_dispatches_per_session?: number; model?: string } | undefined,
): number | undefined {
  if (!roleConfig) return undefined;
  if (typeof roleConfig.max_dispatches_per_session === "number") {
    return roleConfig.max_dispatches_per_session;
  }
  if (roleConfig.model && roleConfig.model in MODEL_DEFAULT_ROLE_CAP) {
    return MODEL_DEFAULT_ROLE_CAP[roleConfig.model];
  }
  return undefined;
}

/**
 * TTL for an outstanding reservation (see {@link Budget.reserve}).
 *
 * Reservations must survive `kill -9` of the reserving process so the cap does
 * not leak slots. To recover, every entry into the reservation path sweeps
 * pending entries older than this TTL. 15 minutes comfortably covers multi-
 * minute planner dispatches but still recovers quickly from crashes.
 */
export const RESERVATION_TTL_MS = 15 * 60_000;

export const UsageSchema = z.object({
  input: z.number().nonnegative().default(0),
  output: z.number().nonnegative().default(0),
  cacheRead: z.number().nonnegative().default(0),
});
export type Usage = z.infer<typeof UsageSchema>;

export const BudgetCapsSchema = z.object({
  max_dispatches_session: z.number().positive().default(DEFAULT_MAX_DISPATCHES),
  max_tokens_warning: z.number().positive().default(DEFAULT_MAX_TOKENS_WARNING),
});
export type BudgetCaps = z.infer<typeof BudgetCapsSchema>;

export const BudgetDispatchSchema = z.object({
  id: z.string(),
  parent_id: z.string().optional(),
  role: z.string(),
  /** Optional model label for ticket-cost / ROI (e.g. SONNET). */
  model: z.string().optional(),
  tier: z.enum(["coordinator", "executor"]),
  tokens_in: z.number().nonnegative(),
  tokens_out: z.number().nonnegative(),
  cache_read: z.number().nonnegative().optional(),
  started_at: z.string(),
  ended_at: z.string(),
  status: z.enum(["running", "ok", "fail", "trunc"]),
});
export type BudgetDispatch = z.infer<typeof BudgetDispatchSchema>;

export const ActivePlanSubtaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(["pending", "in_flight", "done", "failed"]).default("pending"),
  breadcrumb_path: z.string().optional(),
  decisions: z.array(z.string()).default([]),
});
export type ActivePlanSubtask = z.infer<typeof ActivePlanSubtaskSchema>;

export const ActivePlanSchema = z.object({
  path: z.string().min(1),
  planner_dispatch_id: z.string().min(1),
  subtasks: z.array(ActivePlanSubtaskSchema).default([]),
  title: z.string().optional(),
});
export type ActivePlan = z.infer<typeof ActivePlanSchema>;

export const PendingDispatchSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  started_at: z.number().nonnegative(),
});
export type PendingDispatch = z.infer<typeof PendingDispatchSchema>;

export const BudgetStateSchema = z.object({
  session_id: z.string(),
  started_at: z.string(),
  dispatches_count: z.number().nonnegative().default(0),
  tokens_accumulated: UsageSchema,
  caps: BudgetCapsSchema,
  per_role_counts: z.record(z.string(), z.number().nonnegative()).default({}),
  dispatches: z.array(BudgetDispatchSchema).default([]),
  /**
   * Slots reserved by {@link Budget.reserve} but not yet committed or
   * cancelled. Included in remaining-slot math so a crashed reserver can't
   * leak the cap. Entries older than {@link RESERVATION_TTL_MS} are swept
   * the next time any reservation path runs.
   */
  pending: z.array(PendingDispatchSchema).default([]),
  active_plan: ActivePlanSchema.optional(),
});
export type BudgetState = z.infer<typeof BudgetStateSchema>;

export type BudgetCheck = { ok: true } | { ok: false; reason: "SESSION_CAP" | "ROLE_CAP" };

export type ReserveResult =
  | { ok: true; token: string }
  | { ok: false; reason: "SESSION_CAP" | "ROLE_CAP" };

export interface BudgetSummary {
  used: number;
  cap: number;
  tokens: number;
  tokensCap: number;
  warning: boolean;
}

export function getBudgetPath(cwd: string, sessionId: string): string {
  return join(cwd, ".cursor-session", "budget", `${sessionId}.json`);
}

function sweepPending(pending: PendingDispatch[], now: number): PendingDispatch[] {
  return pending.filter((p) => now - p.started_at <= RESERVATION_TTL_MS);
}

/** Test helper and fixtures: write a valid budget JSON in one shot. */
export async function writeBudget(
  cwd: string,
  sessionId: string,
  partial: Partial<BudgetState> & { session_id: string },
): Promise<void> {
  const p = getBudgetPath(cwd, sessionId);
  await mkdir(dirname(p), { recursive: true });
  const base: Record<string, unknown> = {
    session_id: sessionId,
    started_at: new Date().toISOString(),
    dispatches_count: 0,
    tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
    caps: BudgetCapsSchema.parse({}),
    per_role_counts: {},
    dispatches: [],
    pending: [],
    ...partial,
  };
  if (partial.active_plan === null) {
    base.active_plan = undefined;
  }
  const merged = BudgetStateSchema.parse(base);
  await writeFile(p, `${JSON.stringify(merged, null, 2)}\n`);
}

/**
 * One-shot migration from monolithic `.cursor-session/budget.json` to
 * `.cursor-session/budget/<sessionId>.json`. Idempotent if legacy file is absent.
 */
export async function migrateLegacyBudgetIfNeeded(cwd: string, sessionId: string): Promise<void> {
  const legacy = join(cwd, ".cursor-session", "budget.json");
  let raw: string;
  try {
    raw = await readFile(legacy, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    throw err;
  }

  let sidMatches = false;
  try {
    const st = JSON.parse(raw) as { session_id?: unknown };
    sidMatches = typeof st.session_id === "string" && st.session_id === sessionId;
  } catch {
    await rename(legacy, `${legacy}.archived.${Date.now().toString()}`);
    return;
  }

  const target = getBudgetPath(cwd, sessionId);
  await mkdir(dirname(target), { recursive: true });

  if (sidMatches) {
    try {
      await access(target);
      await rename(legacy, `${legacy}.archived.${Date.now().toString()}`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        await rename(legacy, target);
      } else throw err;
    }
  } else {
    await rename(legacy, `${legacy}.archived.${Date.now().toString()}`);
  }
}

/** Hybrid budget tracker: primary=dispatch count, secondary=token warning. */
export class Budget {
  private state: BudgetState | null = null;

  constructor(
    private readonly stateFile: string,
    private readonly defaults: { sessionId: string; caps?: Partial<BudgetCaps> },
  ) {}

  async load(): Promise<BudgetState> {
    return withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        return this.state;
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  /** Same as {@link load}; name matches session-complete and other call sites that expect init semantics. */
  async loadOrInit(): Promise<BudgetState> {
    return this.load();
  }

  /**
   * Advisory, read-only cap check.
   *
   * Used by the `before-mcp-dispatch` hook for fast user feedback before the
   * MCP call is made. Accounts for non-stale pending reservations so the hook
   * does not greenlight a dispatch that {@link reserve} would reject, but does
   * NOT reserve a slot itself — the authoritative atomic reservation happens
   * inside the dispatcher via {@link reserve}. Callers that need to "hold" a
   * slot across the dispatch window MUST call {@link reserve} instead.
   */
  async check(role: string, now: number = Date.now()): Promise<BudgetCheck> {
    const state = await this.load();
    const livePending = state.pending.filter((p) => now - p.started_at <= RESERVATION_TTL_MS);
    if (state.dispatches_count + livePending.length >= state.caps.max_dispatches_session) {
      return { ok: false, reason: "SESSION_CAP" };
    }
    const roleConfig = ROLES[role];
    const roleCap = effectiveRoleCap(roleConfig);
    if (roleCap) {
      const pendingForRole = livePending.filter((p) => p.role === role).length;
      if ((state.per_role_counts[role] ?? 0) + pendingForRole >= roleCap) {
        return { ok: false, reason: "ROLE_CAP" };
      }
    }
    return { ok: true };
  }

  /**
   * Atomically reserve a dispatch slot.
   *
   * Flow (all inside a single {@link withFileLock} window):
   *   1. Read current budget state.
   *   2. Sweep any pending entry older than {@link RESERVATION_TTL_MS} — this
   *      is how we survive `kill -9` without leaking slots forever.
   *   3. Compute remaining = cap - dispatches_count - live_pending.length and
   *      refuse if 0.
   *   4. Append `{ id, role, started_at: now }` to `pending` and write
   *      atomically.
   *
   * The caller's responsibility:
   *   - On success → {@link commit} to finalize the slot with real token counts.
   *   - On failure/timeout → {@link cancel} to release the reservation.
   *   - Otherwise the TTL sweep will reclaim the slot eventually.
   *
   * Token is the caller-provided `id` (typically `generateDispatchId()`), so
   * the reservation and the dispatch log share a single identifier.
   */
  async reserve(id: string, role: string, now: number = Date.now()): Promise<ReserveResult> {
    return withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        const state = this.state;
        const livePending = sweepPending(state.pending, now);
        const roleConfig = ROLES[role];
        const roleCap = effectiveRoleCap(roleConfig);
        const totalUsed = state.dispatches_count + livePending.length;
        if (totalUsed >= state.caps.max_dispatches_session) {
          if (livePending.length !== state.pending.length) {
            state.pending = livePending;
            await mkdir(dirname(this.stateFile), { recursive: true });
            await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
          }
          return { ok: false, reason: "SESSION_CAP" };
        }
        if (roleCap) {
          const pendingForRole = livePending.filter((p) => p.role === role).length;
          const roleUsed = (state.per_role_counts[role] ?? 0) + pendingForRole;
          if (roleUsed >= roleCap) {
            if (livePending.length !== state.pending.length) {
              state.pending = livePending;
              await mkdir(dirname(this.stateFile), { recursive: true });
              await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
            }
            return { ok: false, reason: "ROLE_CAP" };
          }
        }
        const entry = PendingDispatchSchema.parse({ id, role, started_at: now });
        state.pending = [...livePending, entry];
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
        return { ok: true, token: id };
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  /**
   * Finalize a previously {@link reserve}d slot with real token costs.
   *
   * Inside a single lock window we remove `id` from `pending` and apply the
   * same counter bumps that {@link increment} would. The dispatch row itself
   * is still written by `applyDispatchTerminal`, unchanged — commit only owns
   * the running counters, not the historical log. If `id` was never pending
   * (e.g. TTL sweep already reaped it, or caller skipped `reserve`), commit
   * still applies the increment so spend accounting never drops a completed
   * dispatch — but logs a warning via stderr so drift is visible.
   */
  async commit(id: string, role: string, usage: Usage, now: number = Date.now()): Promise<void> {
    await withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        const state = this.state;
        const parsedUsage = UsageSchema.parse(usage);
        const beforeLen = state.pending.length;
        const swept = sweepPending(state.pending, now);
        state.pending = swept.filter((p) => p.id !== id);
        if (state.pending.length === beforeLen) {
          process.stderr.write(
            `[paradius:budget] commit(${id}) had no matching pending reservation — proceeding with counter bump\n`,
          );
        }
        state.dispatches_count += 1;
        state.per_role_counts[role] = (state.per_role_counts[role] ?? 0) + 1;
        state.tokens_accumulated.input += parsedUsage.input;
        state.tokens_accumulated.output += parsedUsage.output;
        state.tokens_accumulated.cacheRead += parsedUsage.cacheRead;
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  /**
   * Release a previously {@link reserve}d slot without charging it.
   *
   * Idempotent — harmless if the slot was already swept by TTL or never
   * existed. Must be called on every non-success path that followed a
   * successful reserve; otherwise the cap leaks a slot for up to
   * {@link RESERVATION_TTL_MS}.
   */
  async cancel(id: string, now: number = Date.now()): Promise<void> {
    await withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        const state = this.state;
        const swept = sweepPending(state.pending, now);
        const filtered = swept.filter((p) => p.id !== id);
        if (filtered.length === state.pending.length && swept.length === state.pending.length) {
          return;
        }
        state.pending = filtered;
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  async increment(role: string, usage: Usage): Promise<void> {
    await withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        const state = this.state;
        const parsedUsage = UsageSchema.parse(usage);
        state.dispatches_count += 1;
        state.per_role_counts[role] = (state.per_role_counts[role] ?? 0) + 1;
        state.tokens_accumulated.input += parsedUsage.input;
        state.tokens_accumulated.output += parsedUsage.output;
        state.tokens_accumulated.cacheRead += parsedUsage.cacheRead;
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  /** Append a completed dispatch row (nested budget parenting). Must run after terminal outcomes. */
  async appendDispatchRecord(dispatch: BudgetDispatch): Promise<void> {
    const row = BudgetDispatchSchema.parse(dispatch);
    await withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        const state = this.state;
        state.dispatches = [...(state.dispatches ?? []), row];
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  async setActivePlan(plan: ActivePlan): Promise<void> {
    const parsed = ActivePlanSchema.parse(plan);
    await withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        this.state.active_plan = parsed;
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  async updateSubtaskStatus(
    id: string,
    status: ActivePlanSubtask["status"],
    breadcrumbPath?: string,
    decisions?: string[],
  ): Promise<void> {
    const statusParsed = ActivePlanSubtaskSchema.shape.status.parse(status);
    await withFileLock(
      this.stateFile,
      async () => {
        await this.reloadLocked();
        if (!this.state) {
          throw new Error("paradius: budget state null after reloadLocked");
        }
        if (!this.state.active_plan) {
          throw new Error("paradius: no active plan to update");
        }
        const idx = this.state.active_plan.subtasks.findIndex((s) => s.id === id);
        if (idx === -1) {
          throw new Error(`paradius: subtask ${id} not found in active plan`);
        }
        const cur = this.state.active_plan.subtasks[idx];
        if (cur === undefined) {
          throw new Error("paradius: subtask index out of range");
        }
        const nextDecisions =
          decisions === undefined
            ? (cur.decisions ?? [])
            : decisions.filter((d) => typeof d === "string" && d.length > 0);
        const merged = ActivePlanSubtaskSchema.parse({
          ...cur,
          status: statusParsed,
          breadcrumb_path: breadcrumbPath ?? cur.breadcrumb_path,
          decisions: nextDecisions,
        });
        const subtasks = [...this.state.active_plan.subtasks];
        subtasks[idx] = merged;
        this.state.active_plan = ActivePlanSchema.parse({
          ...this.state.active_plan,
          subtasks,
        });
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  async reset(): Promise<void> {
    await withFileLock(
      this.stateFile,
      async () => {
        this.state = this.fresh();
        await mkdir(dirname(this.stateFile), { recursive: true });
        await atomicWrite(this.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
      },
      BUDGET_FILE_LOCK_OPTIONS,
    );
  }

  async summary(): Promise<BudgetSummary> {
    const state = await this.load();
    const tokens =
      state.tokens_accumulated.input +
      state.tokens_accumulated.output +
      state.tokens_accumulated.cacheRead;
    return {
      used: state.dispatches_count,
      cap: state.caps.max_dispatches_session,
      tokens,
      tokensCap: state.caps.max_tokens_warning,
      warning: tokens > state.caps.max_tokens_warning,
    };
  }

  private fresh(): BudgetState {
    return BudgetStateSchema.parse({
      session_id: this.defaults.sessionId,
      started_at: new Date().toISOString(),
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: BudgetCapsSchema.parse(this.defaults.caps ?? {}),
      per_role_counts: {},
      dispatches: [],
      pending: [],
    });
  }

  /** Must run inside `withFileLock(this.stateFile, ...)`. */
  private async reloadLocked(): Promise<void> {
    try {
      const raw = await readFile(this.stateFile, "utf8");
      this.state = BudgetStateSchema.parse(JSON.parse(raw));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
      this.state = this.fresh();
      await mkdir(dirname(this.stateFile), { recursive: true });
      await atomicWrite(this.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
    }
  }
}
