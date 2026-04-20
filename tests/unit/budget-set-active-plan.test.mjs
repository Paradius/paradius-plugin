import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ActivePlanSchema, Budget } from "../../dist/config/budget.mjs";

describe("Budget.setActivePlan", () => {
  let base;
  let stateFile;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "paradius-budget-ap-"));
    await mkdir(join(base, "budget"), { recursive: true });
    stateFile = join(base, "budget", "sess-1.json");
    const b = new Budget(stateFile, { sessionId: "sess-1" });
    await b.load();
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("persists active_plan to disk and load() returns it", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    const plan = ActivePlanSchema.parse({
      path: ".cursor-session/sess-1/plan.md",
      planner_dispatch_id: "d-planner-1",
      subtasks: [{ id: "1.1", title: "Task A", status: "pending", decisions: [] }],
    });
    await budget.setActivePlan(plan);
    const b2 = new Budget(stateFile, { sessionId: "sess-1" });
    const st = await b2.load();
    assert.deepEqual(st.active_plan, plan);
  });

  it("overwrites previous active_plan without changing dispatches_count or tokens_accumulated", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await budget.increment("implementer", { input: 1, output: 2, cacheRead: 0 });
    const st0 = await budget.load();
    const dc = st0.dispatches_count;
    const tok = { ...st0.tokens_accumulated };

    await budget.setActivePlan(
      ActivePlanSchema.parse({
        path: "a/plan.md",
        planner_dispatch_id: "p1",
        subtasks: [{ id: "x", title: "X", status: "pending", decisions: [] }],
      }),
    );
    await budget.setActivePlan(
      ActivePlanSchema.parse({
        path: "b/plan.md",
        planner_dispatch_id: "p2",
        subtasks: [{ id: "y", title: "Y", status: "pending", decisions: [] }],
      }),
    );
    const st = await budget.load();
    assert.equal(st.dispatches_count, dc);
    assert.deepEqual(st.tokens_accumulated, tok);
    assert.equal(st.active_plan.path, "b/plan.md");
    assert.equal(st.active_plan.planner_dispatch_id, "p2");
  });

  it("concurrent setActivePlan calls — last write wins without file corruption", async () => {
    const p1 = ActivePlanSchema.parse({
      path: "plan-a.md",
      planner_dispatch_id: "a",
      subtasks: [{ id: "1", title: "A", status: "pending", decisions: [] }],
    });
    const p2 = ActivePlanSchema.parse({
      path: "plan-b.md",
      planner_dispatch_id: "b",
      subtasks: [{ id: "2", title: "B", status: "pending", decisions: [] }],
    });
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await Promise.all([budget.setActivePlan(p1), budget.setActivePlan(p2)]);
    const st = await budget.load();
    assert.ok(st.active_plan.path === "plan-a.md" || st.active_plan.path === "plan-b.md");
    const raw = await readFile(stateFile, "utf8");
    JSON.parse(raw);
    assert.ok(true);
  });

  it("ActivePlanSchema rejects plan without path or without subtasks shape", () => {
    assert.throws(() => ActivePlanSchema.parse({ planner_dispatch_id: "x", subtasks: [] }));
    assert.throws(() =>
      ActivePlanSchema.parse({
        path: "p.md",
        planner_dispatch_id: "x",
        subtasks: [{ title: "no id" }],
      }),
    );
  });
});
