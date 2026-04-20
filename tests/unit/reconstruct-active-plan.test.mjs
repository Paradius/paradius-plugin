import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { getBudgetPath } from "../../dist/config/budget.mjs";
import { reconstruct } from "../../dist/lib/session-reconstruction.mjs";

describe("reconstruct active plan fields", () => {
  let cwd;
  let sessionId;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-recon-"));
    sessionId = "sess-recon-1";
    await mkdir(join(cwd, ".cursor-session", sessionId, "breadcrumbs"), { recursive: true });
    await writeFile(
      join(cwd, ".cursor-session", sessionId, "breadcrumbs", "x.md"),
      "role: a\n",
      "utf8",
    );
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  async function writeBudget(obj) {
    const p = getBudgetPath(cwd, sessionId);
    await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
    await writeFile(p, `${JSON.stringify(obj, null, 2)}\n`, "utf8");
  }

  it("without active_plan — activePlan, planContent, currentSubtaskId undefined", async () => {
    await writeBudget({
      session_id: sessionId,
      started_at: "2026-01-01T00:00:00.000Z",
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
    });
    const s = await reconstruct(sessionId, { cwd });
    assert.equal(s.activePlan, undefined);
    assert.equal(s.planContent, undefined);
    assert.equal(s.currentSubtaskId, undefined);
  });

  it("with active_plan and plan.md — fields populated", async () => {
    const planPath = join(cwd, ".cursor-session", sessionId, "plan.md");
    await writeFile(planPath, "# My plan\n", "utf8");
    await writeBudget({
      session_id: sessionId,
      started_at: "2026-01-01T00:00:00.000Z",
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
      active_plan: {
        path: `.cursor-session/${sessionId}/plan.md`,
        planner_dispatch_id: "d1",
        subtasks: [
          { id: "a", title: "A", status: "pending", decisions: [] },
          { id: "b", title: "B", status: "pending", decisions: [] },
        ],
      },
    });
    const s = await reconstruct(sessionId, { cwd });
    assert.ok(s.activePlan);
    assert.equal(s.planContent?.trim(), "# My plan");
    assert.equal(s.currentSubtaskId, "a");
  });

  it("active_plan but missing plan file — planContent undefined", async () => {
    await writeBudget({
      session_id: sessionId,
      started_at: "2026-01-01T00:00:00.000Z",
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
      active_plan: {
        path: ".cursor-session/sess-recon-1/missing.md",
        planner_dispatch_id: "d1",
        subtasks: [{ id: "z", title: "Z", status: "pending", decisions: [] }],
      },
    });
    const s = await reconstruct(sessionId, { cwd });
    assert.ok(s.activePlan);
    assert.equal(s.planContent, undefined);
    assert.equal(s.currentSubtaskId, "z");
  });

  it("currentSubtaskId prefers first in_flight", async () => {
    await writeBudget({
      session_id: sessionId,
      started_at: "2026-01-01T00:00:00.000Z",
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
      active_plan: {
        path: "p.md",
        planner_dispatch_id: "d1",
        subtasks: [
          { id: "s1", title: "S1", status: "done", decisions: [] },
          { id: "s2", title: "S2", status: "in_flight", decisions: [] },
          { id: "s3", title: "S3", status: "pending", decisions: [] },
        ],
      },
    });
    const s = await reconstruct(sessionId, { cwd });
    assert.equal(s.currentSubtaskId, "s2");
  });

  it("currentSubtaskId first pending when no in_flight", async () => {
    await writeBudget({
      session_id: sessionId,
      started_at: "2026-01-01T00:00:00.000Z",
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
      active_plan: {
        path: "p.md",
        planner_dispatch_id: "d1",
        subtasks: [
          { id: "s1", title: "S1", status: "done", decisions: [] },
          { id: "s2", title: "S2", status: "done", decisions: [] },
          { id: "s3", title: "S3", status: "pending", decisions: [] },
          { id: "s4", title: "S4", status: "pending", decisions: [] },
        ],
      },
    });
    const s = await reconstruct(sessionId, { cwd });
    assert.equal(s.currentSubtaskId, "s3");
  });

  it("currentSubtaskId undefined when all done", async () => {
    await writeBudget({
      session_id: sessionId,
      started_at: "2026-01-01T00:00:00.000Z",
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
      active_plan: {
        path: "p.md",
        planner_dispatch_id: "d1",
        subtasks: [
          { id: "s1", title: "S1", status: "done", decisions: [] },
          { id: "s2", title: "S2", status: "done", decisions: [] },
        ],
      },
    });
    const s = await reconstruct(sessionId, { cwd });
    assert.equal(s.currentSubtaskId, undefined);
  });
});
