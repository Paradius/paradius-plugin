import assert from "node:assert/strict";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Budget, getBudgetPath, writeBudget } from "../../dist/config/budget.mjs";

test("two concurrent updateSubtaskStatus calls produce one of the inputs, not their concat", async () => {
  const cwd = join(tmpdir(), `paradius-cc-${Date.now()}`);
  const sid = "sess-cc1";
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
  const bp = getBudgetPath(cwd, sid);
  const b1 = new Budget(bp, { sessionId: sid });
  const b2 = new Budget(bp, { sessionId: sid });
  await Promise.all([
    b1.updateSubtaskStatus("t1", "in_flight", "x.md", ["A"]),
    b2.updateSubtaskStatus("t1", "done", "y.md", ["B"]),
  ]);
  const state = JSON.parse(await readFile(bp, "utf8"));
  const t1 = state.active_plan.subtasks.find((s) => s.id === "t1");
  assert.ok(
    JSON.stringify(t1.decisions) === JSON.stringify(["A"]) ||
      JSON.stringify(t1.decisions) === JSON.stringify(["B"]),
    `expected [A] or [B], got ${JSON.stringify(t1.decisions)}`,
  );
  await rm(cwd, { recursive: true });
});
