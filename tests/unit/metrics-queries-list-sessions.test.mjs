import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { listSessions } from "../../dist/lib/metrics-queries.mjs";

describe("listSessions", () => {
  let dir;
  const nowIso = new Date().toISOString();
  const oldIso = "2020-01-01T12:00:00.000Z";

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-ls-"));
    const logDir = join(dir, ".cursor-session", "logs");
    await mkdir(logDir, { recursive: true });
    const lines = [
      JSON.stringify({
        ts: "2020-01-01T10:00:00.000Z",
        event: "hook.sessionStart",
        sessionId: "s_done",
        profile: "p1",
      }),
      JSON.stringify({
        ts: "2020-01-01T10:01:00.000Z",
        event: "mcp.dispatch.start",
        sessionId: "s_done",
        dispatchId: "d1",
        parentId: null,
        role: "explore",
        tier: "executor",
        model: "m1",
      }),
      JSON.stringify({
        ts: "2020-01-01T10:02:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: "s_done",
        dispatchId: "d1",
        role: "explore",
        status: "ok",
        tokensOut: 10,
      }),
      JSON.stringify({
        ts: "2020-01-02T10:00:00.000Z",
        event: "hook.sessionStart",
        sessionId: "s_disrupted",
        profile: "p2",
      }),
      JSON.stringify({
        ts: "2020-01-02T10:01:00.000Z",
        event: "mcp.dispatch.start",
        sessionId: "s_disrupted",
        dispatchId: "d2",
        parentId: null,
        role: "implementer",
        tier: "executor",
        model: "m2",
      }),
      JSON.stringify({
        ts: "2020-01-02T10:02:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: "s_disrupted",
        dispatchId: "d2",
        role: "implementer",
        status: "fail",
        tokensOut: 5,
      }),
      JSON.stringify({
        ts: nowIso,
        event: "hook.sessionStart",
        sessionId: "s_running",
        profile: "p3",
      }),
      JSON.stringify({
        ts: nowIso,
        event: "mcp.dispatch.start",
        sessionId: "s_running",
        dispatchId: "d3",
        parentId: null,
        role: "shell",
        tier: "executor",
      }),
      JSON.stringify({
        ts: nowIso,
        event: "mcp.dispatch.end",
        sessionId: "s_running",
        dispatchId: "d3",
        role: "shell",
        status: "ok",
        tokensOut: 3,
      }),
    ];
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
    const doneDir = join(dir, ".cursor-session", "s_done");
    await mkdir(doneDir, { recursive: true });
    await writeFile(join(doneDir, ".session.done"), "{}", "utf8");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns three sessions ordered by lastTs desc", async () => {
    const { items, total } = await listSessions(dir);
    assert.equal(total, 3);
    assert.equal(items.length, 3);
    assert.equal(items[0].sessionId, "s_running");
    assert.equal(items[1].sessionId, "s_disrupted");
    assert.equal(items[2].sessionId, "s_done");
  });

  it("filters status done", async () => {
    const { items, total } = await listSessions(dir, { status: "done" });
    assert.equal(total, 1);
    assert.equal(items[0].sessionId, "s_done");
  });

  it("filters from/to on started", async () => {
    const { total } = await listSessions(dir, { from: "2020-01-02", to: "2020-01-02" });
    assert.equal(total, 1);
  });

  it("paginates with limit and offset", async () => {
    const { items, total } = await listSessions(dir, { limit: 2, offset: 1 });
    assert.equal(total, 3);
    assert.equal(items.length, 2);
    assert.equal(items[0].sessionId, "s_disrupted");
    assert.equal(items[1].sessionId, "s_done");
  });

  it("marks all-ok without done marker as disrupted when idle", async () => {
    const logDir = join(dir, ".cursor-session", "logs");
    await writeFile(
      join(logDir, "paradius.ndjson"),
      `${JSON.stringify({
        ts: oldIso,
        event: "mcp.dispatch.start",
        sessionId: "s_idle",
        dispatchId: "dx",
        parentId: null,
        role: "explore",
        tier: "executor",
      })}\n${JSON.stringify({
        ts: oldIso,
        event: "mcp.dispatch.end",
        sessionId: "s_idle",
        dispatchId: "dx",
        role: "explore",
        status: "ok",
        tokensOut: 1,
      })}\n`,
      "utf8",
    );
    const { items } = await listSessions(dir, { status: "disrupted" });
    const idle = items.find((i) => i.sessionId === "s_idle");
    assert.ok(idle);
    assert.equal(idle.finalStatus, "disrupted");
  });
});
