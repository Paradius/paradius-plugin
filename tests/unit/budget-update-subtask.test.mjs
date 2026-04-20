import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ActivePlanSchema, Budget } from "../../dist/config/budget.mjs";

async function seedActivePlan(stateFile) {
  const budget = new Budget(stateFile, { sessionId: "sess-1" });
  await budget.load();
  await budget.setActivePlan(
    ActivePlanSchema.parse({
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [
        { id: "a", title: "A", status: "pending", decisions: [] },
        { id: "b", title: "B", status: "pending", decisions: [] },
      ],
    }),
  );
}

describe("Budget.updateSubtaskStatus", () => {
  let base;
  let stateFile;

  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "paradius-budget-us-"));
    await mkdir(join(base, "budget"), { recursive: true });
    stateFile = join(base, "budget", "sess-1.json");
    await seedActivePlan(stateFile);
  });

  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("updates status for one subtask", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await budget.updateSubtaskStatus("a", "done", "bc/a.md");
    const st = await budget.load();
    assert.equal(st.active_plan.subtasks[0].status, "done");
    assert.equal(st.active_plan.subtasks[0].breadcrumb_path, "bc/a.md");
    assert.equal(st.active_plan.subtasks[1].status, "pending");
  });

  it("leaves other subtasks intact", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await budget.updateSubtaskStatus("a", "failed");
    assert.equal((await budget.load()).active_plan.subtasks[1].title, "B");
  });

  it("replaces decisions across calls (invariant #15: equals latest dispatch decisions)", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await budget.updateSubtaskStatus("a", "in_flight", undefined, ["d1"]);
    await budget.updateSubtaskStatus("a", "done", undefined, ["d2"]);
    const st = await budget.load();
    assert.deepEqual(st.active_plan.subtasks[0].decisions, ["d2"]);
  });

  it("throws when there is no active_plan", async () => {
    const empty = await mkdtemp(join(tmpdir(), "paradius-budget-us2-"));
    await mkdir(join(empty, "budget"), { recursive: true });
    const sf = join(empty, "budget", "sess-x.json");
    const b = new Budget(sf, { sessionId: "sess-x" });
    await b.load();
    await assert.rejects(() => b.updateSubtaskStatus("a", "done"), /no active plan/);
    await rm(empty, { recursive: true, force: true });
  });

  it("throws when subtask id is missing", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await assert.rejects(() => budget.updateSubtaskStatus("nope", "done"), /not found/);
  });

  it("throws on invalid status via schema", async () => {
    const budget = new Budget(stateFile, { sessionId: "sess-1" });
    await assert.rejects(
      () => budget.updateSubtaskStatus("a", /** @type {any} */ ("bogus")),
      /(Invalid enum|expected)/i,
    );
  });
});
