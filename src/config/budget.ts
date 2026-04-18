import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { atomicWrite, withFileLock } from "../lib/atomic-write.js";
import { ROLES } from "./roles/index.js";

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

export const BudgetStateSchema = z.object({
  session_id: z.string(),
  started_at: z.string(),
  dispatches_count: z.number().nonnegative().default(0),
  tokens_accumulated: UsageSchema,
  caps: BudgetCapsSchema,
  per_role_counts: z.record(z.string(), z.number().nonnegative()).default({}),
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

/** Hybrid budget tracker: primary=dispatch count, secondary=token warning. */
export class Budget {
  private state: BudgetState | null = null;
  private readonly lockFile: string;

  constructor(
    private readonly stateFile: string,
    private readonly defaults: { sessionId: string; caps?: Partial<BudgetCaps> },
  ) {
    this.lockFile = `${this.stateFile}.lock`;
  }

  async load(): Promise<BudgetState> {
    return withFileLock(this.lockFile, async () => {
      await this.reloadLocked();
      if (!this.state) {
        throw new Error("paradius: budget state null after reloadLocked");
      }
      return this.state;
    });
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
    await withFileLock(this.lockFile, async () => {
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
    });
  }

  async reset(): Promise<void> {
    await withFileLock(this.lockFile, async () => {
      this.state = this.fresh();
      await mkdir(dirname(this.stateFile), { recursive: true });
      await atomicWrite(this.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
    });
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
    });
  }

  /** Must run inside `withFileLock(this.lockFile, ...)`. */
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
