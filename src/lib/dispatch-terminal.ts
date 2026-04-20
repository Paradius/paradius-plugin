import { readFile } from "node:fs/promises";
import {
  ActivePlanSchema,
  type ActivePlanSubtask,
  ActivePlanSubtaskSchema,
  BUDGET_FILE_LOCK_OPTIONS,
  type BudgetDispatch,
  BudgetDispatchSchema,
  type BudgetState,
  BudgetStateSchema,
} from "../config/budget.js";
import { atomicWrite } from "./atomic-write.js";
import { withFileLock } from "./file-lock.js";

export interface ParsedPlannerPlan {
  path: string;
  subtasks: { id: string; title: string }[];
}

export interface ApplyDispatchTerminalArgs {
  dispatch: BudgetDispatch;
  roleName: string;
  dispatchId: string;
  outputOk: boolean;
  subtaskId?: string;
  plan?: ParsedPlannerPlan | null;
  decisions?: string[];
  breadcrumbPath?: string;
  /**
   * Concrete model id used to spawn the dispatch (e.g. "composer-2",
   * "claude-4.6-sonnet-medium-thinking"). Persisted on the budget row so
   * ticket-cost aggregation can classify spend per model instead of
   * falling back to SONNET via {@link inferModelKey}.
   */
  model?: string;
}

export type ApplyDispatchTerminalResult =
  | { ok: true; state: BudgetState }
  | { ok: false; code: "BUDGET_DESYNC"; message: string };

export async function applyDispatchTerminal(
  budgetPath: string,
  sessionId: string,
  input: ApplyDispatchTerminalArgs,
): Promise<ApplyDispatchTerminalResult> {
  return withFileLock(
    budgetPath,
    async () => {
      let current: BudgetState;
      try {
        const raw = await readFile(budgetPath, "utf8");
        current = BudgetStateSchema.parse(JSON.parse(raw));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") {
          return {
            ok: false,
            code: "BUDGET_DESYNC",
            message: `paradius: budget file missing at ${budgetPath}`,
          };
        }
        throw err;
      }

      const row = BudgetDispatchSchema.parse({
        ...input.dispatch,
        ...(input.model !== undefined ? { model: input.model } : {}),
      });
      let next: BudgetState = {
        ...current,
        dispatches: [...current.dispatches, row],
      };

      if (input.outputOk && input.plan && input.roleName === "planner") {
        next = {
          ...next,
          active_plan: ActivePlanSchema.parse({
            path: input.plan.path,
            planner_dispatch_id: input.dispatchId,
            subtasks: input.plan.subtasks.map((s) => ({
              id: s.id,
              title: s.title,
              status: "pending" as const,
              decisions: [],
            })),
          }),
        };
      }

      if (input.subtaskId) {
        if (!next.active_plan) {
          return {
            ok: false,
            code: "BUDGET_DESYNC",
            message: "paradius: no active plan to update",
          };
        }
        const idx = next.active_plan.subtasks.findIndex((s) => s.id === input.subtaskId);
        if (idx < 0) {
          return {
            ok: false,
            code: "BUDGET_DESYNC",
            message: `paradius: subtask ${input.subtaskId} not found in active plan`,
          };
        }
        const statusForSubtask: ActivePlanSubtask["status"] = input.outputOk ? "done" : "failed";
        const cur = next.active_plan.subtasks[idx];
        if (cur === undefined) {
          return {
            ok: false,
            code: "BUDGET_DESYNC",
            message: "paradius: subtask index out of range",
          };
        }
        const nextDecisions =
          input.decisions === undefined
            ? (cur.decisions ?? [])
            : input.decisions.filter((d) => typeof d === "string" && d.length > 0);
        const merged = ActivePlanSubtaskSchema.parse({
          ...cur,
          status: statusForSubtask,
          breadcrumb_path: input.breadcrumbPath?.trim()
            ? input.breadcrumbPath
            : cur.breadcrumb_path,
          decisions: nextDecisions,
        });
        const subtasks = [...next.active_plan.subtasks];
        subtasks[idx] = merged;
        next = {
          ...next,
          active_plan: ActivePlanSchema.parse({
            ...next.active_plan,
            subtasks,
          }),
        };
      }

      await atomicWrite(budgetPath, `${JSON.stringify(next, null, 2)}\n`);
      return { ok: true, state: next };
    },
    BUDGET_FILE_LOCK_OPTIONS,
  );
}
