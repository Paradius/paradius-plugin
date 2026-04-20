import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

describe("dashboard HTML", () => {
  let dir;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it("GET / serves dashboard HTML", async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-dhtml-"));
    await mkdir(join(dir, ".cursor-session", "logs"), { recursive: true });
    await writeFile(join(dir, ".cursor-session", "logs", "paradius.ndjson"), "", "utf8");
    await writeFile(join(dir, "package.json"), '{"version":"1"}', "utf8");
    const srv = await createDashboardServer({ cwd: dir, port: 0 });
    try {
      const r = await fetch(`${srv.url}/`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
      const body = await r.text();
      assert.ok(body.includes("<title>Paradius Analytics</title>"));
      assert.ok(body.includes("#/"));
      assert.ok(body.includes("#/sessions"));
      assert.ok(body.includes("#/roles"));
      assert.ok(body.includes("#/hooks"));
      assert.ok(body.includes("#/truncations"));
      assert.ok(body.includes("#/sessions/") || body.includes("'#/sessions/'"));
      assert.ok(body.includes("alpinejs"));
      assert.ok(body.includes("chart.js"));
      assert.ok(body.includes("function app()"));
    } finally {
      await srv.close();
    }
  });
});
