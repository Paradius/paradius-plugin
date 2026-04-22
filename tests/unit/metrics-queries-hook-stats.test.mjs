import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { hookStats } from "../../dist/lib/metrics-queries.mjs";

describe("hookStats", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-hs-"));
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    const rows = [];
    for (let i = 0; i < 3; i += 1) {
      rows.push(
        JSON.stringify({
          ts: "2026-02-10T12:00:00.000Z",
          event: "hook.beforeShellMutatorDeny",
          sessionId: "s1",
          decision: "deny",
          cmd: `echo ${i}`,
        }),
      );
    }
    rows.push(
      JSON.stringify({
        ts: "2026-02-10T12:01:00.000Z",
        event: "hook.beforeCompactWarn",
        sessionId: "s1",
        decision: "warn",
      }),
    );
    await writeFile(join(logDir, "paradius.ndjson"), `${rows.join("\n")}\n`, "utf8");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("groups denies and warns into separate entries", async () => {
    const stats = await hookStats(dir);
    assert.equal(stats.length, 2);
    const deny = stats.find((s) => s.decision === "deny");
    assert.ok(deny);
    assert.equal(deny.count, 3);
    assert.equal(deny.hook, "hook.beforeShellMutatorDeny");
    const warn = stats.find((s) => s.decision === "warn");
    assert.ok(warn);
    assert.equal(warn.count, 1);
  });

  it("respects sampleLimit", async () => {
    const stats = await hookStats(dir, { sampleLimit: 2 });
    const deny = stats.find((s) => s.decision === "deny");
    assert.equal(deny.samples.length, 2);
  });

  it("filters by from", async () => {
    const logDir = join(dir, ".cursor-session", "logs-test");
    await writeFile(
      join(logDir, "paradius.ndjson"),
      `${JSON.stringify({
        ts: "2019-01-01T00:00:00.000Z",
        event: "hook.beforeShellMutatorDeny",
        decision: "deny",
      })}\n${JSON.stringify({
        ts: "2026-02-10T12:00:00.000Z",
        event: "hook.beforeShellMutatorDeny",
        decision: "deny",
      })}\n`,
      "utf8",
    );
    const stats = await hookStats(dir, { from: "2026-02-01" });
    assert.equal(stats[0].count, 1);
  });
});
