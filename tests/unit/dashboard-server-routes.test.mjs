import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  createDashboardServer,
  parseQueryOpts,
  redactCwdInMessage,
} from "../../dist/dashboard/server.mjs";

describe("dashboard server routes", () => {
  async function withServer(fn) {
    const dir = await mkdtemp(join(tmpdir(), "paradius-dsh-"));
    const logDir = join(dir, ".cursor-session", "logs");
    await mkdir(logDir, { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "x", version: "9.9.9-test" }),
      "utf8",
    );
    const lines = [
      JSON.stringify({
        ts: "2026-01-01T10:00:00.000Z",
        event: "hook.sessionStart",
        sessionId: "abc12345",
        profile: "simpl",
      }),
      JSON.stringify({
        ts: "2026-01-01T10:01:00.000Z",
        event: "mcp.dispatch.start",
        sessionId: "abc12345",
        dispatchId: "rootx",
        parentId: null,
        role: "explore",
        tier: "executor",
      }),
      JSON.stringify({
        ts: "2026-01-01T10:02:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: "abc12345",
        dispatchId: "rootx",
        role: "explore",
        status: "ok",
        durationMs: 1,
        tokensOut: 2,
      }),
    ];
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
    const doneDir = join(dir, ".cursor-session", "abc12345");
    await mkdir(doneDir, { recursive: true });
    await writeFile(join(doneDir, ".session.done"), "{}", "utf8");
    const srv = await createDashboardServer({ cwd: dir, port: 0 });
    const auth = { Authorization: `Bearer ${srv.token}` };
    try {
      await fn(srv.url, auth);
    } finally {
      await srv.close();
      await rm(dir, { recursive: true, force: true });
    }
  }

  it("GET /api/health returns version", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/health`, { headers: auth });
      assert.equal(r.status, 200);
      const j = await r.json();
      assert.equal(j.ok, true);
      assert.equal(j.version, "9.9.9-test");
    });
  });

  it("GET /api/overview returns shape", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/overview`, { headers: auth });
      assert.equal(r.status, 200);
      const j = await r.json();
      assert.ok("totals" in j && "today" in j && "topRoles" in j);
    });
  });

  it("GET /api/sessions filters and paginates", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/sessions?status=done&limit=2`, { headers: auth });
      assert.equal(r.status, 200);
      const j = await r.json();
      assert.equal(j.total, 1);
      assert.equal(j.items.length, 1);
    });
  });

  it("GET /api/sessions/:id returns session detail", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/sessions/abc12345`, { headers: auth });
      assert.equal(r.status, 200);
      const j = await r.json();
      assert.equal(j.session.summary.sessionId, "abc12345");
      assert.ok(Array.isArray(j.session.tree));
    });
  });

  it("rejects traversal session id", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/sessions/${encodeURIComponent("../etc/passwd")}`, {
        headers: auth,
      });
      assert.equal(r.status, 400);
      const j = await r.json();
      assert.equal(j.error.code, "INVALID_SESSION_ID");
    });
  });

  it("404 for unknown session", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/sessions/nope-nope-nope`, { headers: auth });
      assert.equal(r.status, 404);
    });
  });

  it("GET /api/roles/stats accepts from", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/roles/stats?from=2026-01-01`, { headers: auth });
      assert.equal(r.status, 200);
      assert.ok(Array.isArray(await r.json()));
    });
  });

  it("GET unknown returns 404 JSON", async () => {
    await withServer(async (base, auth) => {
      const r = await fetch(`${base}/api/unknown`, { headers: auth });
      assert.equal(r.status, 404);
    });
  });

  it("parseQueryOpts rejects bad params", () => {
    assert.ok("error" in parseQueryOpts("?limit=-1"));
    assert.ok("error" in parseQueryOpts("?limit=abc"));
    assert.ok("error" in parseQueryOpts("?status=maybe"));
    assert.ok("error" in parseQueryOpts("?from=99-99-99"));
  });

  it("redactCwdInMessage strips cwd", () => {
    const cwd = "/tmp/secret";
    assert.equal(redactCwdInMessage(cwd, `err: ${cwd} done`), "err: <cwd> done");
  });
});
