import assert from "node:assert/strict";
import { readFile, readdir, rm } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { logParadius } from "../../dist/lib/logger.mjs";

describe("logParadius", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-log-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("appends valid NDJSON lines in order", async () => {
    for (let i = 0; i < 100; i++) {
      await logParadius(dir, { event: "test.append", i });
    }
    const p = join(dir, ".cursor-session", "logs-test", "paradius.ndjson");
    const raw = await readFile(p, "utf8");
    const lines = raw.trim().split("\n");
    assert.equal(lines.length, 100);
    for (let i = 0; i < 100; i++) {
      const j = JSON.parse(lines[i]);
      assert.equal(j.event, "test.append");
      assert.equal(j.i, i);
      assert.match(j.ts, /^\d{4}-\d{2}-\d{2}T/);
    }
  });
});
