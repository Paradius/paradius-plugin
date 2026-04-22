import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

test("/api/production-readiness returns cross-over, install state, ticket preview", async () => {
  const cwd = join(tmpdir(), `pdx-readiness-${Date.now()}`);
  const installDir = join(tmpdir(), `pdx-install-${Date.now()}`);
  await mkdir(join(cwd, "docs", "evidence"), { recursive: true });
  await mkdir(installDir, { recursive: true });
  await writeFile(join(cwd, "docs", "evidence", "cross-over-report.md"), "# Bench\n", "utf8");
  await writeFile(
    join(installDir, ".paradius-install-state.json"),
    JSON.stringify({
      version: 1,
      installed_sha: "a".repeat(40),
      previous_sha: null,
      installed_at: new Date().toISOString(),
      source_path: "/x",
      tool_version: "1.0.0",
    }),
    "utf8",
  );

  const prevInstallDir = process.env.PARADIUS_INSTALL_DIR;
  process.env.PARADIUS_INSTALL_DIR = installDir;
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/production-readiness?limit=5`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(typeof body.last_updated_at, "string");
    assert.ok(body.cross_over?.markdown?.includes("Bench"));
    assert.ok(
      body.cross_over?.resolved_path
        ?.replace(/\\/g, "/")
        .endsWith("docs/evidence/cross-over-report.md"),
    );
    assert.equal(body.install_state?.kind, "present");
    assert.equal(body.install_state?.data?.tool_version, "1.0.0");
    assert.ok(Array.isArray(body.ticket_cost_preview?.rows));
    assert.equal(body.ticket_cost_preview?.limit, 5);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true, force: true });
    await rm(installDir, { recursive: true, force: true });
    process.env.PARADIUS_INSTALL_DIR = prevInstallDir;
  }
});

test("/api/production-readiness rejects invalid limit", async () => {
  const cwd = join(tmpdir(), `pdx-readiness-bad-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/production-readiness?limit=0`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    assert.equal(r.status, 400);
  } finally {
    await s.close();
    await rm(cwd, { recursive: true, force: true });
  }
});
