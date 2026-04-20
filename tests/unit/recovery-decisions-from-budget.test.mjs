import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { reconstruct } from "../../dist/lib/session-reconstruction.mjs";

test("reconstruct prefers budget.active_plan.subtasks[i].decisions when breadcrumbs absent", async () => {
  const cwd = join(tmpdir(), `paradius-rec-${Date.now()}`);
  const sid = "sess-rec1";
  await mkdir(join(cwd, ".cursor-session", sid, "breadcrumbs"), { recursive: true });
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
    ],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [{ id: "t1", title: "x", status: "done", decisions: ["budget-decision"] }],
    },
  });
  const summary = await reconstruct(sid, { cwd });
  assert.ok(summary.bySubtask?.t1?.decisions?.includes("budget-decision"));
  assert.ok(summary.allDecisions.includes("budget-decision"));
  await rm(cwd, { recursive: true });
});
