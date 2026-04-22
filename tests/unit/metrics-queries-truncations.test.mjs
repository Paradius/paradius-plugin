import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { truncations } from "../../dist/lib/metrics-queries.mjs";

describe("truncations", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-tr-"));
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    const lines = [];
    for (let i = 0; i < 5; i += 1) {
      const id = `ok${i}`;
      lines.push(
        JSON.stringify({
          ts: `2026-04-0${i + 1}T10:00:00.000Z`,
          event: "mcp.dispatch.start",
          sessionId: "s1",
          dispatchId: id,
          parentId: null,
          role: "explore",
          tier: "executor",
        }),
        JSON.stringify({
          ts: `2026-04-0${i + 1}T10:01:00.000Z`,
          event: "mcp.dispatch.end",
          sessionId: "s1",
          dispatchId: id,
          role: "explore",
          status: "ok",
          tokensOut: 1,
          durationMs: 10,
        }),
      );
    }
    for (let i = 0; i < 2; i += 1) {
      const id = `tr${i}`;
      lines.push(
        JSON.stringify({
          ts: `2026-05-0${i + 1}T10:00:00.000Z`,
          event: "mcp.dispatch.start",
          sessionId: "s1",
          dispatchId: id,
          parentId: null,
          role: "implementer",
          tier: "executor",
        }),
        JSON.stringify({
          ts: `2026-05-0${i + 1}T10:01:00.000Z`,
          event: "mcp.dispatch.end",
          sessionId: "s1",
          dispatchId: id,
          role: "implementer",
          status: "trunc",
          tokensOut: 99,
          durationMs: 50,
        }),
      );
    }
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns only truncated dispatches sorted by ts desc", async () => {
    const items = await truncations(dir);
    assert.equal(items.length, 2);
    assert.ok(items.every((x) => x.tokensOut === 99));
    assert.ok(items[0].ts >= items[1].ts);
  });

  it("respects limit", async () => {
    const items = await truncations(dir, { limit: 1 });
    assert.equal(items.length, 1);
  });
});
