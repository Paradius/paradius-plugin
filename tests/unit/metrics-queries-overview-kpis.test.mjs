import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { overviewKpis } from "../../dist/lib/metrics-queries.mjs";

describe("overviewKpis", () => {
  let dir;
  const today = new Date().toISOString().slice(0, 10);
  const oldDay = "2015-06-01";

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-ov-"));
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    const lines = [
      JSON.stringify({
        ts: `${today}T08:00:00.000Z`,
        event: "mcp.dispatch.start",
        sessionId: "sa",
        dispatchId: "d1",
        parentId: null,
        role: "explore",
        model: "composer-2",
      }),
      JSON.stringify({
        ts: `${today}T08:01:00.000Z`,
        event: "mcp.dispatch.end",
        sessionId: "sa",
        dispatchId: "d1",
        status: "ok",
        tokensOut: 5,
      }),
      JSON.stringify({
        ts: `${oldDay}T08:00:00.000Z`,
        event: "mcp.dispatch.start",
        sessionId: "sb",
        dispatchId: "d2",
        parentId: null,
        role: "shell",
        model: "sonnet",
      }),
      JSON.stringify({
        ts: `${today}T09:00:00.000Z`,
        event: "hook.beforeShellMutatorDeny",
        sessionId: "sa",
        decision: "deny",
      }),
      JSON.stringify({
        ts: `${today}T09:01:00.000Z`,
        event: "mcp.dispatch.end",
        sessionId: "sa",
        dispatchId: "d3",
        status: "trunc",
        tokensOut: 1,
      }),
    ];
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("counts today dispatches and denies and builds last7Days", async () => {
    const k = await overviewKpis(dir);
    assert.equal(k.today.dispatches, 1);
    assert.equal(k.today.denies, 1);
    assert.equal(k.today.truncations, 1);
    assert.equal(k.last7Days.length, 7);
    const todayRow = k.last7Days.find((d) => d.day === today);
    assert.ok(todayRow);
    assert.ok(todayRow.dispatches >= 1);
    assert.equal(k.totals.sessions, 2);
    assert.ok(k.totals.dispatches >= 2);
  });
});
