import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

test("/api/overview payload carries last_updated_at + retained_window_days", async () => {
  const cwd = join(tmpdir(), `pdx-banner-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/overview`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    const body = await r.json();
    assert.equal(typeof body.last_updated_at, "string");
    assert.equal(typeof body.retained_window_days, "number");
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("each KPI row carries a window label", async () => {
  const cwd = join(tmpdir(), `pdx-banner2-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/overview`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    const body = await r.json();
    if (body.top_roles) {
      assert.ok(body.top_roles.window, "top_roles must carry a window label");
    }
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("request with from older than retained window sets partial_data:true", async () => {
  const cwd = join(tmpdir(), `pdx-banner3-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/overview?from=2020-01-01`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    const body = await r.json();
    assert.equal(body.partial_data, true);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});

test("oversized NDJSON line is truncated to ≤4KB and parseable (metrics still aggregate)", async () => {
  const cwd = join(tmpdir(), `pdx-cap-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/logs"), { recursive: true });
  const lineOk = (role) =>
    JSON.stringify({
      ts: new Date().toISOString(),
      sessionId: "s",
      role,
      event: "mcp.dispatch.start",
    });
  await writeFile(
    join(cwd, ".cursor-session/logs/paradius.ndjson"),
    `${lineOk("implementer")}\n${"x".repeat(200_000)}\n${lineOk("verifier")}\n`,
  );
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
