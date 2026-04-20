import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Budget, getBudgetPath } from "../../dist/config/budget.mjs";
import { writeSessionDone } from "../../dist/lib/session-complete.mjs";
import { detectIncompleteSessions, reconstruct } from "../../dist/lib/session-reconstruction.mjs";
import { sessionDir } from "../../dist/lib/session-state.mjs";

describe("session recovery flow (integration)", () => {
  let cwd;
  const sessionId = "sess-recovery-int";

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-srf-"));
    await mkdir(join(cwd, ".cursor-session", sessionId, "breadcrumbs"), { recursive: true });
    const bc = join(cwd, ".cursor-session", sessionId, "breadcrumbs", "001.md");
    await writeFile(bc, "role: implementer\ntask: t\n", "utf8");
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("planner → implementer updates → disrupted dispatch → recover → session done", async () => {
    const planRel = `.cursor-session/${sessionId}/plan.md`;
    const planAbs = join(cwd, planRel);
    await writeFile(planAbs, "# Recovery integration plan\n", "utf8");

    const budget = new Budget(getBudgetPath(cwd, sessionId), { sessionId });
    await budget.load();
    await budget.setActivePlan({
      path: planRel,
      planner_dispatch_id: "planner-dispatch",
      subtasks: [
        { id: "t1", title: "First", status: "pending", decisions: [] },
        { id: "t2", title: "Second", status: "pending", decisions: [] },
        { id: "t3", title: "Third", status: "pending", decisions: [] },
      ],
    });
    await budget.updateSubtaskStatus("t1", "done", ".cursor-session/x/breadcrumbs/a.md");
    await budget.updateSubtaskStatus("t2", "failed");
    const d1 = randomUUID();
    const started = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    const ended = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    await budget.appendDispatchRecord({
      id: d1,
      role: "implementer",
      tier: "executor",
      tokens_in: 1,
      tokens_out: 1,
      started_at: started,
      ended_at: ended,
      status: "fail",
    });

    const budgetPath = getBudgetPath(cwd, sessionId);
    const bcPath = join(cwd, ".cursor-session", sessionId, "breadcrumbs", "001.md");
    const old = new Date(Date.now() - 10 * 60 * 1000);
    await utimes(budgetPath, old, old);
    await utimes(bcPath, old, old);

    const incomplete = await detectIncompleteSessions(cwd, { currentSessionId: "other-session" });
    assert.ok(incomplete.some((r) => r.sessionId === sessionId));

    const summary = await reconstruct(sessionId, { cwd });
    assert.ok(summary.activePlan);
    assert.equal(summary.activePlan.subtasks.length, 3);
    assert.equal(summary.activePlan.subtasks[0].status, "done");
    assert.equal(summary.activePlan.subtasks[1].status, "failed");
    assert.equal(summary.activePlan.subtasks[2].status, "pending");
    assert.equal(summary.currentSubtaskId, "t3");
    assert.ok(summary.planContent?.includes("Recovery integration plan"));

    const sdir = sessionDir(sessionId, cwd);
    await writeSessionDone(sdir, { outcome: "gates-passed" });

    const afterDone = await detectIncompleteSessions(cwd, { currentSessionId: "other-session" });
    assert.ok(!afterDone.some((r) => r.sessionId === sessionId));
  });
});
