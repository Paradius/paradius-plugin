import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { detectIncompleteSessions } from "../../dist/lib/session-reconstruction.mjs";

test("reports session with all-ok dispatches but active_plan.subtasks pending", async () => {
  const cwd = join(tmpdir(), `paradius-dp-${Date.now()}-${Math.random()}`);
  const sid = "sess-plan1";
  await mkdir(join(cwd, ".cursor-session", sid), { recursive: true });
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const iso = new Date(Date.now() - 10 * 60_000).toISOString();
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: iso,
        ended_at: iso,
        status: "ok",
      },
    ],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p1",
      subtasks: [
        { id: "t1", title: "done task", status: "done", decisions: [] },
        { id: "t2", title: "pending task", status: "pending", decisions: [] },
      ],
    },
  });
  const out = await detectIncompleteSessions(cwd, { currentSessionId: "other" });
  const row = out.find((r) => r.sessionId === sid);
  assert.ok(row);
  assert.equal(row.kind, "plan-incomplete");
  assert.ok(row.pending_subtasks?.includes("t2"));
  await rm(cwd, { recursive: true });
});
