import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { logParadius, resolveLogScope, resolveParadiusNdjsonDir } from "../../dist/lib/logger.mjs";
import { listNdjsonSources } from "../../dist/lib/metrics-queries.mjs";

describe("PARADIUS_LOG_SCOPE ndjson paths", () => {
  let prev;
  let dir;

  beforeEach(async () => {
    prev = process.env.PARADIUS_LOG_SCOPE;
    dir = await mkdtemp(join(tmpdir(), "pdx-ls-"));
  });

  afterEach(async () => {
    if (prev === undefined) process.env.PARADIUS_LOG_SCOPE = undefined;
    else process.env.PARADIUS_LOG_SCOPE = prev;
    await rm(dir, { recursive: true, force: true });
  });

  it("(a) scope=test writes under logs-test/paradius.ndjson", async () => {
    process.env.PARADIUS_LOG_SCOPE = "test";
    assert.equal(resolveLogScope(), "test");
    await logParadius(dir, { event: "t.scopeTest" });
    const p = join(dir, ".cursor-session", "logs-test", "paradius.ndjson");
    const body = await readFile(p, "utf8");
    assert.match(body, /"event":"t.scopeTest"/);
  });

  it("(b) scope=prod writes under logs/paradius.ndjson", async () => {
    process.env.PARADIUS_LOG_SCOPE = "prod";
    assert.equal(resolveLogScope(), "prod");
    await logParadius(dir, { event: "t.scopeProd" });
    const p = join(dir, ".cursor-session", "logs", "paradius.ndjson");
    const body = await readFile(p, "utf8");
    assert.match(body, /"event":"t.scopeProd"/);
  });

  it("(c) scope=test does not touch existing prod log file", async () => {
    const prod = join(dir, ".cursor-session", "logs", "paradius.ndjson");
    await mkdir(dirname(prod), { recursive: true });
    await writeFile(prod, "SENTINEL-PROD\n", "utf8");
    process.env.PARADIUS_LOG_SCOPE = "test";
    await logParadius(dir, { event: "t.isolation" });
    const prodAfter = await readFile(prod, "utf8");
    assert.equal(prodAfter.trim(), "SENTINEL-PROD");
    const testDir = join(dir, ".cursor-session", "logs-test");
    const files = await readdir(testDir);
    assert.ok(files.includes("paradius.ndjson"));
  });

  it("listNdjsonSources(cwd, prod) always uses …/logs even when env is test", async () => {
    process.env.PARADIUS_LOG_SCOPE = "test";
    const sources = await listNdjsonSources(dir, "prod");
    assert.ok(sources.length >= 1);
    assert.equal(resolveParadiusNdjsonDir(dir, "prod"), join(dir, ".cursor-session", "logs"));
    assert.match(sources[sources.length - 1].path, /[\\/]logs[\\/]paradius\.ndjson$/);
  });
});
