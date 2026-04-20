import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { writeSessionMarker } from "../../dist/lib/session-marker.mjs";
import { detectIncompleteSessions } from "../../dist/lib/session-reconstruction.mjs";

test("reports session where all dispatches ok but no .session.done + idle", async () => {
  const cwd = join(tmpdir(), `paradius-drn-${Date.now()}-${Math.random()}`);
  const sid = "sess-allok1";
  await mkdir(join(cwd, ".cursor-session", sid), { recursive: true });
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const oldIso = new Date(Date.now() - 10 * 60_000).toISOString();
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: oldIso,
        ended_at: oldIso,
        status: "ok",
      },
      {
        id: "d2",
        role: "verifier",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: oldIso,
        ended_at: oldIso,
        status: "ok",
      },
    ],
    active_plan: null,
  });
  const out = await detectIncompleteSessions(cwd, { currentSessionId: "other" });
  assert.ok(out.some((r) => r.sessionId === sid && r.kind === "unclosed"));
  await rm(cwd, { recursive: true });
});

test("does NOT report if .session.done structured marker present with outcome 'gates-passed'", async () => {
  const cwd = join(tmpdir(), `paradius-drn2-${Date.now()}-${Math.random()}`);
  const sid = "sess-done1";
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
    active_plan: null,
  });
  await writeSessionMarker(join(cwd, ".cursor-session", sid), {
    outcome: "gates-passed",
    dispatch_stats: { ok: 1, fail: 0, trunc: 0, running: 0 },
    gate_evidence: { reviewer_breadcrumbs: ["r.md"], verifier_breadcrumbs: ["v.md"] },
  });
  const out = await detectIncompleteSessions(cwd, { currentSessionId: "other" });
  assert.equal(
    out.find((r) => r.sessionId === sid),
    undefined,
  );
  await rm(cwd, { recursive: true });
});
