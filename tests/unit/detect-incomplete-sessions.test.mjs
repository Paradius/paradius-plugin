import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BudgetStateSchema, getBudgetPath } from "../../dist/config/budget.mjs";
import { detectIncompleteSessions } from "../../dist/lib/session-reconstruction.mjs";

const TEN_MIN_MS = 10 * 60 * 1000;
const ONE_MIN_MS = 60 * 1000;

function isoMinutesAgo(mins) {
  return new Date(Date.now() - mins * 60 * 1000).toISOString();
}

function makeBudget(sessionId, statuses, { startMinAgo = 30, endMinAgo = 10 } = {}) {
  const dispatches = statuses.map((status, idx) => ({
    id: `d-${String(idx + 1)}`,
    role: "explore",
    tier: "executor",
    tokens_in: 100,
    tokens_out: 50,
    started_at: isoMinutesAgo(startMinAgo - idx),
    ended_at: isoMinutesAgo(endMinAgo),
    status,
  }));
  return BudgetStateSchema.parse({
    session_id: sessionId,
    started_at: isoMinutesAgo(startMinAgo),
    dispatches_count: statuses.length,
    tokens_accumulated: { input: 100, output: 50, cacheRead: 0 },
    caps: { max_dispatches_session: 10, max_tokens_warning: 500000 },
    per_role_counts: {},
    dispatches,
  });
}

async function writeSessionFixture(root, sessionId, opts) {
  const {
    statuses = ["ok"],
    idleMs = TEN_MIN_MS,
    withMarker = false,
    withBudget = true,
    withBreadcrumb = true,
    withLegacyClosedMarker = false,
    withStructuredClosedMarker = false,
  } = opts;

  const sessionPath = join(root, ".cursor-session", sessionId);
  await mkdir(sessionPath, { recursive: true });

  if (withBudget) {
    await mkdir(join(root, ".cursor-session", "budget"), { recursive: true });
    const endMinAgo = Math.round(idleMs / 60000);
    const state = makeBudget(sessionId, statuses, {
      startMinAgo: endMinAgo + 20,
      endMinAgo,
    });
    await writeFile(getBudgetPath(root, sessionId), `${JSON.stringify(state, null, 2)}\n`);
  }

  if (withBreadcrumb) {
    const bcDir = join(sessionPath, "breadcrumbs");
    await mkdir(bcDir, { recursive: true });
    const bcPath = join(bcDir, "001-dispatch-planner-x.md");
    await writeFile(bcPath, "role: planner\ntask: test\n");
    const targetSec = (Date.now() - idleMs) / 1000;
    await utimes(bcPath, targetSec, targetSec);
  }

  if (withLegacyClosedMarker) {
    await writeFile(
      join(sessionPath, ".session.done"),
      `${JSON.stringify({
        version: 1,
        outcome: "user-closed",
        completed_at: new Date().toISOString(),
        dispatch_stats: { ok: 1, fail: 0, trunc: 0, running: 0 },
        gate_evidence: null,
      })}\n`,
    );
  } else if (withStructuredClosedMarker) {
    await writeFile(
      join(sessionPath, ".session.done"),
      `${JSON.stringify({
        version: 1,
        outcome: "gates-passed",
        completed_at: new Date().toISOString(),
        dispatch_stats: { ok: 1, fail: 0, trunc: 0, running: 0 },
        gate_evidence: { reviewer_breadcrumbs: ["r.md"], verifier_breadcrumbs: ["v.md"] },
      })}\n`,
    );
  } else if (withMarker) {
    await writeFile(join(sessionPath, ".session.done"), "");
  }
}

function sessionIds(rows) {
  return rows.map((r) => r.sessionId).sort();
}

describe("detectIncompleteSessions", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-incomplete-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("does NOT report clean session with all 'ok' dispatches when a closed marker exists", async () => {
    await writeSessionFixture(root, "clean-sess", {
      statuses: ["ok", "ok", "ok"],
      idleMs: TEN_MIN_MS,
      withLegacyClosedMarker: true,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(result, []);
  });

  it("reports session with a 'running' dispatch", async () => {
    await writeSessionFixture(root, "running-sess", {
      statuses: ["running"],
      idleMs: TEN_MIN_MS,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(sessionIds(result), ["running-sess"]);
    assert.equal(result[0].kind, "disrupted");
  });

  it("reports session with a 'fail' dispatch", async () => {
    await writeSessionFixture(root, "fail-sess", {
      statuses: ["fail"],
      idleMs: TEN_MIN_MS,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(sessionIds(result), ["fail-sess"]);
    assert.equal(result[0].kind, "disrupted");
  });

  it("reports session with a 'trunc' dispatch", async () => {
    await writeSessionFixture(root, "trunc-sess", {
      statuses: ["trunc"],
      idleMs: TEN_MIN_MS,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(sessionIds(result), ["trunc-sess"]);
    assert.equal(result[0].kind, "disrupted");
  });

  it("does NOT report session with structured .session.done marker even if 'running'", async () => {
    await writeSessionFixture(root, "done-sess", {
      statuses: ["running"],
      idleMs: TEN_MIN_MS,
      withStructuredClosedMarker: true,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(result, []);
  });

  it("does NOT report fresh disrupted session below stale threshold", async () => {
    await writeSessionFixture(root, "fresh-sess", {
      statuses: ["running"],
      idleMs: ONE_MIN_MS,
    });
    const result = await detectIncompleteSessions(root, { staleAfterMs: 5 * 60 * 1000 });
    assert.deepEqual(result, []);
  });

  it("does NOT report session without budget file", async () => {
    await writeSessionFixture(root, "no-budget-sess", {
      idleMs: TEN_MIN_MS,
      withBudget: false,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(result, []);
  });

  it("skips the current session id even when disrupted", async () => {
    await writeSessionFixture(root, "current-sess", {
      statuses: ["running"],
      idleMs: TEN_MIN_MS,
    });
    const result = await detectIncompleteSessions(root, { currentSessionId: "current-sess" });
    assert.deepEqual(result, []);
  });

  it("returns only the disrupted session when mixing clean, disrupted, and closed sessions", async () => {
    await writeSessionFixture(root, "mix-clean", {
      statuses: ["ok", "ok"],
      idleMs: TEN_MIN_MS,
      withLegacyClosedMarker: true,
    });
    await writeSessionFixture(root, "mix-disrupted", {
      statuses: ["running"],
      idleMs: TEN_MIN_MS,
    });
    await writeSessionFixture(root, "mix-done", {
      statuses: ["running"],
      idleMs: TEN_MIN_MS,
      withStructuredClosedMarker: true,
    });
    const result = await detectIncompleteSessions(root);
    assert.deepEqual(sessionIds(result), ["mix-disrupted"]);
    assert.equal(result[0].kind, "disrupted");
  });
});
