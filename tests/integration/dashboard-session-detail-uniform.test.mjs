import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

async function seedSessionNdjson(cwd, sessionId) {
  await mkdir(join(cwd, ".cursor-session/logs"), { recursive: true });
  await writeFile(
    join(cwd, ".cursor-session/logs/paradius.ndjson"),
    `${JSON.stringify({
      ts: "2026-01-01T00:00:00Z",
      sessionId,
      event: "hook.sessionStart",
    })}\n`,
  );
}

test("session exists → 200 with { session, budget }", async () => {
  const cwd = join(tmpdir(), `pdx-sd-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await mkdir(join(cwd, ".cursor-session/sess-x"), { recursive: true });
  await seedSessionNdjson(cwd, "sess-x");
  await writeBudget(cwd, "sess-x", { session_id: "sess-x", dispatches: [], active_plan: null });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/sessions/sess-x`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.ok(body.session);
    assert.ok(body.budget !== undefined);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("session exists but budget deleted → 200 with { session, budget: null }", async () => {
  const cwd = join(tmpdir(), `pdx-sd2-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/sess-x/breadcrumbs"), { recursive: true });
  await seedSessionNdjson(cwd, "sess-x");
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/sessions/sess-x`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.ok(body.session);
    assert.equal(body.budget, null);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("session missing entirely → 404 {error:{code:'NOT_FOUND'}}", async () => {
  const cwd = join(tmpdir(), `pdx-sd3-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/sessions/nothing`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 404);
    const body = await r.json();
    assert.equal(body.error.code, "NOT_FOUND");
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});
