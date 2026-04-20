import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

async function seedLog(cwd, entries) {
  await mkdir(join(cwd, ".cursor-session/logs"), { recursive: true });
  const body = entries
    .map((e) =>
      JSON.stringify({
        ts: new Date(e.ts).toISOString(),
        sessionId: "s1",
        role: e.role,
        event: "mcp.dispatch.start",
      }),
    )
    .join("\n");
  await writeFile(join(cwd, ".cursor-session/logs/paradius.ndjson"), body);
}

test("overview ?from=2026-04-10&to=2026-04-15 only counts events in window", async () => {
  const cwd = join(tmpdir(), `pdx-ft-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  await seedLog(cwd, [
    { ts: "2026-04-05T00:00:00Z", role: "implementer" },
    { ts: "2026-04-12T00:00:00Z", role: "implementer" },
    { ts: "2026-04-12T00:00:00Z", role: "implementer" },
    { ts: "2026-04-20T00:00:00Z", role: "implementer" },
  ]);
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/overview?from=2026-04-10&to=2026-04-15`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.dispatch_count, 2, `expected 2 in-window, got ${body.dispatch_count}`);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("overview without ?from&to counts all retained", async () => {
  const cwd = join(tmpdir(), `pdx-ft2-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  await seedLog(cwd, [
    { ts: "2026-04-05T00:00:00Z", role: "implementer" },
    { ts: "2026-04-12T00:00:00Z", role: "implementer" },
  ]);
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/overview`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    const body = await r.json();
    assert.equal(body.dispatch_count, 2);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("overview ?from=bad returns 400 with BAD_QUERY", async () => {
  const cwd = join(tmpdir(), `pdx-ft3-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/overview?from=nope`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 400);
    const body = await r.json();
    assert.equal(body.error.code, "BAD_QUERY");
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("analytics-cmd passes --from to server (URL scheme)", async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  const r = spawnSync(
    "node",
    [
      "dist/paradius.mjs",
      "analytics",
      "--from",
      "2026-04-01",
      "--to",
      "2026-04-30",
      "--no-open",
      "--port",
      "0",
    ],
    {
      encoding: "utf8",
      timeout: 8000,
      env: { ...process.env, PARADIUS_STOPWHEN_TEST: "1" },
      cwd: root,
    },
  );
  assert.match(r.stdout, /from=2026-04-01.*to=2026-04-30/);
});
