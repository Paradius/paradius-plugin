import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { gunzipSync } from "node:zlib";
import { logParadius } from "../../dist/lib/logger.mjs";

describe("logParadius rotation", () => {
  let dir;
  let prevMax;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-rot-"));
    prevMax = process.env.PARADIUS_TEST_NDJSON_MAX_BYTES;
    process.env.PARADIUS_TEST_NDJSON_MAX_BYTES = "200";
  });

  afterEach(async () => {
    if (prevMax === undefined) process.env.PARADIUS_TEST_NDJSON_MAX_BYTES = undefined;
    else process.env.PARADIUS_TEST_NDJSON_MAX_BYTES = prevMax;
    await rm(dir, { recursive: true, force: true });
  });

  it("rotates when file exceeds max bytes and preserves prior content in gz", async () => {
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    const nd = join(logDir, "paradius.ndjson");
    const first = JSON.stringify({
      ts: new Date().toISOString(),
      event: "seed",
      n: 1,
    });
    await writeFile(nd, `${first}\n${"x".repeat(250)}\n`, "utf8");

    await logParadius(dir, { event: "after-rotate", n: 2 });

    assert.ok(!existsSync(nd) || (await readFile(nd, "utf8")).includes("after-rotate"));

    const gzFiles = (await readdir(logDir)).filter((f) => f.endsWith(".gz"));
    assert.ok(gzFiles.length >= 1, "expected at least one .gz rotated file");
    const gzPath = join(logDir, gzFiles[0]);
    const inner = gunzipSync(await readFile(gzPath));
    const s = inner.toString("utf8");
    assert.ok(s.includes('"event":"seed"'), s.slice(0, 200));
  });
});
