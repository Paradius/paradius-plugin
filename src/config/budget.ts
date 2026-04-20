import { access, mkdir, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "../lib/atomic-write.js";
import { type FileLockOptions, withFileLock } from "../lib/file-lock.js";
import { ROLES } from "./roles/index.js";

/** Budget file may see many concurrent readers/writers; allow more retries than default file-lock. */
const BUDGET_LOCK_OPTS: FileLockOptions = { maxAttempts: 200, retryMs: 20 };

export const DEFAULT_MAX_DISPATCHES = 10;
export const DEFAULT_MAX_TOKENS_WARNING = 500_000;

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
  tier: z.enum(["coordinator", "executor"]),
  tokens_in: z.number().nonnegative(),
  tokens_out: z.number().nonnegative(),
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
});
export type ActivePlan = z.infer<typeof ActivePlanSchema>;

export const BudgetStateSchema = z.object({
  session_id: z.string(),
  started_at: z.string(),
  dispatches_count: z.number().nonnegative().default(0),
  tokens_accumulated: UsageSchema,
  caps: BudgetCapsSchema,
  per_role_counts: z.record(z.string(), z.number().nonnegative()).default({}),
  dispatches: z.array(BudgetDispatchSchema).default([]),
  active_plan: ActivePlanSchema.optional(),
});
export type BudgetState = z.infer<typeof BudgetStateSchema>;

export type BudgetCheck = { ok: true } | { ok: false; reason: "SESSION_CAP" | "ROLE_CAP" };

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
    await rename(legacy, `${legacy}.deprecated.${Date.now().toString()}`);
    return;
  }

  const target = getBudgetPath(cwd, sessionId);
  await mkdir(dirname(target), { recursive: true });

  if (sidMatches) {
    try {
      await access(target);
      await rename(legacy, `${legacy}.deprecated.${Date.now().toString()}`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        await rename(legacy, target);
      } else throw err;
    }
  } else {
    await rename(legacy, `${legacy}.deprecated.${Date.now().toString()}`);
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
      BUDGET_LOCK_OPTS,
    );
  }

  async check(role: string): Promise<BudgetCheck> {
    const state = await this.load();
    if (state.dispatches_count >= state.caps.max_dispatches_session) {
      return { ok: false, reason: "SESSION_CAP" };
    }
    const roleConfig = ROLES[role];
    const roleCap = roleConfig?.max_dispatches_per_session;
    if (roleCap && (state.per_role_counts[role] ?? 0) >= roleCap) {
      return { ok: false, reason: "ROLE_CAP" };
    }
    return { ok: true };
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
      BUDGET_LOCK_OPTS,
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
      BUDGET_LOCK_OPTS,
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
      BUDGET_LOCK_OPTS,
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
        let nextDecisions = cur.decisions ?? [];
        if (decisions !== undefined && decisions.length > 0) {
          nextDecisions = [...nextDecisions, ...decisions.filter((d) => d.length > 0)];
        }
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
      BUDGET_LOCK_OPTS,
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
      BUDGET_LOCK_OPTS,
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
