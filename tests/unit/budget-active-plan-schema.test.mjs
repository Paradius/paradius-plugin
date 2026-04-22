import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ActivePlanSchema,
  ActivePlanSubtaskSchema,
  BudgetStateSchema,
} from "../../dist/config/budget.mjs";

describe("BudgetStateSchema active_plan extension", () => {
  const baseState = {
    session_id: "sess-1",
    started_at: "2026-04-19T00:00:00.000Z",
    dispatches_count: 0,
    tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
    caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
    per_role_counts: {},
    dispatches: [],
  };

  it("parses a BudgetState without active_plan (absence is fine)", () => {
    const parsed = BudgetStateSchema.parse(baseState);
    assert.equal(parsed.active_plan, undefined);
  });

  it("parses and round-trips a BudgetState with a full active_plan", () => {
    const withPlan = {
      ...baseState,
      active_plan: {
        path: ".cursor-session/sess-1/plan.md",
        planner_dispatch_id: "disp-planner-001",
        subtasks: [
          {
            id: "1.1",
            title: "First subtask",
            status: "pending",
            breadcrumb_path: ".cursor-session/sess-1/breadcrumbs/001-dispatch.md",
            decisions: ["use-zod"],
          },
          {
            id: "1.2",
            title: "Second subtask",
            status: "in_flight",
            decisions: [],
          },
        ],
      },
    };
    const parsed = BudgetStateSchema.parse(withPlan);
    assert.equal(parsed.active_plan.path, ".cursor-session/sess-1/plan.md");
    assert.equal(parsed.active_plan.planner_dispatch_id, "disp-planner-001");
    assert.equal(parsed.active_plan.subtasks.length, 2);
    assert.equal(parsed.active_plan.subtasks[0].id, "1.1");
    assert.equal(parsed.active_plan.subtasks[0].status, "pending");
    assert.deepEqual(parsed.active_plan.subtasks[0].decisions, ["use-zod"]);
    assert.equal(parsed.active_plan.subtasks[1].status, "in_flight");
    const reparsed = BudgetStateSchema.parse(JSON.parse(JSON.stringify(parsed)));
    assert.deepEqual(reparsed, parsed);
  });

  it("ActivePlanSubtaskSchema defaults status to pending and decisions to []", () => {
    const parsed = ActivePlanSubtaskSchema.parse({ id: "2.1", title: "A subtask" });
    assert.equal(parsed.status, "pending");
    assert.deepEqual(parsed.decisions, []);
  });

  it("ActivePlanSubtaskSchema.status rejects an invalid value", () => {
    assert.throws(() => ActivePlanSubtaskSchema.parse({ id: "2.1", title: "A", status: "random" }));
  });

  it("ActivePlanSchema requires path and planner_dispatch_id", () => {
    assert.throws(() => ActivePlanSchema.parse({ planner_dispatch_id: "d1" }));
    assert.throws(() => ActivePlanSchema.parse({ path: "p" }));
  });

  it("ActivePlanSchema accepts optional plan title for session display alias", () => {
    const p = ActivePlanSchema.parse({
      path: "a/plan.md",
      planner_dispatch_id: "d1",
      subtasks: [],
      title: "Refactor session recovery",
    });
    assert.equal(p.title, "Refactor session recovery");
  });
});
