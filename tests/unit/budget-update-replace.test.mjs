import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Budget, getBudgetPath, writeBudget } from "../../dist/config/budget.mjs";

async function mkSess() {
  const cwd = join(tmpdir(), `paradius-rep-${Date.now()}-${Math.random()}`);
  const sid = "sess-rep1";
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [{ id: "t1", title: "x", status: "pending", decisions: [] }],
    },
  });
  return { cwd, sid };
}

test("updateSubtaskStatus replaces decisions across calls", async () => {
  const { cwd, sid } = await mkSess();
  const b = new Budget(getBudgetPath(cwd, sid), { sessionId: sid });
  await b.updateSubtaskStatus("t1", "in_flight", "001.md", ["A1", "A2"]);
  await b.updateSubtaskStatus("t1", "done", "002.md", ["B1"]);
  const s = (await b.loadOrInit()).active_plan.subtasks.find((x) => x.id === "t1");
  assert.deepEqual(s.decisions, ["B1"], "replaced, not appended");
  assert.equal(s.status, "done");
  assert.equal(s.breadcrumb_path, "002.md");
  await rm(cwd, { recursive: true });
});

test("updateSubtaskStatus with undefined decisions keeps prior decisions", async () => {
  const { cwd, sid } = await mkSess();
  const b = new Budget(getBudgetPath(cwd, sid), { sessionId: sid });
  await b.updateSubtaskStatus("t1", "in_flight", "001.md", ["keep-me"]);
  await b.updateSubtaskStatus("t1", "done", "002.md", undefined);
  const s = (await b.loadOrInit()).active_plan.subtasks.find((x) => x.id === "t1");
  assert.deepEqual(s.decisions, ["keep-me"]);
  await rm(cwd, { recursive: true });
});

test("updateSubtaskStatus with empty-array decisions clears prior decisions", async () => {
  const { cwd, sid } = await mkSess();
  const b = new Budget(getBudgetPath(cwd, sid), { sessionId: sid });
  await b.updateSubtaskStatus("t1", "in_flight", "001.md", ["old"]);
  await b.updateSubtaskStatus("t1", "done", "002.md", []);
  const s = (await b.loadOrInit()).active_plan.subtasks.find((x) => x.id === "t1");
  assert.deepEqual(s.decisions, []);
  await rm(cwd, { recursive: true });
});
