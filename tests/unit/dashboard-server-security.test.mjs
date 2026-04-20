import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

describe("dashboard server security", () => {
  let dir;

  afterEach(async () => {
    if (dir) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      dir = undefined;
    }
  });

  it("binds to 127.0.0.1", async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-dsec-"));
    await mkdir(join(dir, ".cursor-session", "logs"), { recursive: true });
    await writeFile(join(dir, ".cursor-session", "logs", "paradius.ndjson"), "", "utf8");
    await writeFile(join(dir, "package.json"), '{"version":"1"}', "utf8");
    const srv = await createDashboardServer({ cwd: dir, port: 0 });
    try {
      const u = new URL(srv.url);
      assert.equal(u.hostname, "127.0.0.1");
    } finally {
      await srv.close();
    }
  });

  it("server source uses loopback only (no 0.0.0.0 bind)", () => {
    const path = fileURLToPath(new URL("../../src/dashboard/server.ts", import.meta.url));
    const src = readFileSync(path, "utf8");
    assert.ok(src.includes('"127.0.0.1"'));
    assert.ok(!src.includes("0.0.0.0"));
  });

  it("responses omit CORS allow-origin", async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-dsec2-"));
    await mkdir(join(dir, ".cursor-session", "logs"), { recursive: true });
    await writeFile(join(dir, ".cursor-session", "logs", "paradius.ndjson"), "", "utf8");
    await writeFile(join(dir, "package.json"), '{"version":"1"}', "utf8");
    const srv = await createDashboardServer({ cwd: dir, port: 0 });
    try {
      const r = await fetch(`${srv.url}/api/health`, {
        headers: { Authorization: `Bearer ${srv.token}` },
      });
      assert.equal(r.headers.get("access-control-allow-origin"), null);
    } finally {
      await srv.close();
    }
  });

  it("POST returns 405", async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-dsec3-"));
    await mkdir(join(dir, ".cursor-session", "logs"), { recursive: true });
    await writeFile(join(dir, ".cursor-session", "logs", "paradius.ndjson"), "", "utf8");
    await writeFile(join(dir, "package.json"), '{"version":"1"}', "utf8");
    const srv = await createDashboardServer({ cwd: dir, port: 0 });
    try {
      const r = await fetch(`${srv.url}/api/health`, { method: "POST" });
      assert.equal(r.status, 405);
    } finally {
      await srv.close();
    }
  });
});
