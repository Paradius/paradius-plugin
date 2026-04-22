import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { rolesStats } from "../../dist/lib/metrics-queries.mjs";

function dispatchPair(id, ts, role, model, durationMs, status) {
  return [
    JSON.stringify({
      ts,
      event: "mcp.dispatch.start",
      sessionId: "s1",
      dispatchId: id,
      parentId: null,
      role,
      tier: "executor",
      model,
    }),
    JSON.stringify({
      ts,
      event: "mcp.dispatch.end",
      sessionId: "s1",
      dispatchId: id,
      role,
      status,
      durationMs,
      tokensIn: 1,
      tokensOut: 2,
    }),
  ];
}

describe("rolesStats", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-rs-"));
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    const durations = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
    const lines = [];
    for (let i = 0; i < 8; i += 1) {
      lines.push(
        ...dispatchPair(
          `d${i}`,
          "2026-03-15T10:00:00.000Z",
          "implementer",
          "composer-2",
          durations[i],
          "ok",
        ),
      );
    }
    lines.push(
      ...dispatchPair("d8", "2026-03-15T10:00:00.000Z", "implementer", "composer-2", 100, "fail"),
    );
    lines.push(
      ...dispatchPair("d9", "2026-03-15T10:00:00.000Z", "implementer", "sonnet", 100, "trunc"),
    );
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("aggregates implementer role with rates and percentiles", async () => {
    const rows = await rolesStats(dir);
    const impl = rows.find((r) => r.role === "implementer");
    assert.ok(impl);
    assert.equal(impl.count, 10);
    assert.equal(impl.failRate, 0.1);
    assert.equal(impl.truncRate, 0.1);
    assert.equal(impl.p50Ms, 400);
    assert.equal(impl.p95Ms, 800);
    assert.equal(impl.models["composer-2"], 9);
    assert.equal(impl.models.sonnet, 1);
  });

  it("filters by from date on dispatch end ts", async () => {
    const logDir = join(dir, ".cursor-session", "logs-test");
    const lines = [
      ...dispatchPair("a1", "2026-01-01T00:00:00.000Z", "shell", "x", 50, "ok"),
      ...dispatchPair("a2", "2026-06-01T00:00:00.000Z", "shell", "x", 50, "ok"),
    ];
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
    const rows = await rolesStats(dir, { from: "2026-06-01" });
    const sh = rows.find((r) => r.role === "shell");
    assert.equal(sh?.count, 1);
  });
});
