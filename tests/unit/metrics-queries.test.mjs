import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  buildDispatchTree,
  buildSessionSummary,
  iterateAllNdjson,
  topRoles,
} from "../../dist/lib/metrics-queries.mjs";

describe("metrics-queries", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-mq-"));
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    const lines = [
      JSON.stringify({
        ts: "2026-04-18T10:00:00.000Z",
        event: "hook.sessionStart",
        sessionId: "s1",
        profile: "simpl",
      }),
      JSON.stringify({
        ts: "2026-04-18T10:01:00.000Z",
        event: "mcp.dispatch.start",
        sessionId: "s1",
        dispatchId: "d1",
        parentId: null,
        role: "explore",
        tier: "executor",
      }),
      JSON.stringify({
        ts: "2026-04-18T10:02:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: "s1",
        dispatchId: "d1",
        role: "explore",
        tokensIn: 100,
        tokensOut: 50,
        durationMs: 1000,
        status: "ok",
      }),
    ];
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("buildSessionSummary aggregates session s1", async () => {
    const s = await buildSessionSummary(dir, "s1");
    assert.ok(s);
    assert.equal(s.sessionId, "s1");
    assert.equal(s.profile, "simpl");
    assert.equal(s.dispatchStarts, 1);
    assert.equal(s.tokensIn, 100);
    assert.equal(s.tokensOut, 50);
    assert.equal(s.roleCounts.get("explore")?.ok, 1);
  });

  it("topRoles lists explore", async () => {
    const rows = await topRoles(dir, 10);
    assert.ok(rows.some((r) => r.role === "explore"));
  });

  it("buildDispatchTree links root d1", async () => {
    const t = await buildDispatchTree(dir, "d1");
    assert.ok(t);
    assert.equal(t.dispatchId, "d1");
    assert.equal(t.role, "explore");
  });

  it("oversized NDJSON line is salvaged via truncateNdjsonLine (truncated marker)", async () => {
    const logDir = join(dir, ".cursor-session", "logs-test");
    const huge = JSON.stringify({
      ts: "2026-04-18T10:00:00.000Z",
      event: "mcp.dispatch.start",
      sessionId: "s1",
      payload: "x".repeat(20_000),
    });
    await writeFile(join(logDir, "paradius.ndjson"), `${huge}\n`, "utf8");
    const rows = [];
    for await (const row of iterateAllNdjson(dir)) {
      rows.push(row);
    }
    assert.equal(rows.length, 1);
    assert.equal(rows[0].truncated, true);
  });
});
