import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import {
  __recoverOrphanRotationsForTest,
  __triggerRotateForTest,
  logParadius,
} from "../../dist/lib/logger.mjs";

const NDJSON = "paradius.ndjson";

describe("logParadius rotation recovery", () => {
  let dir;
  let logDir;
  let prevMax;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-rot-recover-"));
    logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    prevMax = process.env.PARADIUS_TEST_NDJSON_MAX_BYTES;
  });

  afterEach(async () => {
    process.env.PARADIUS_TEST_NDJSON_MAX_BYTES = prevMax ?? "";
    await rm(dir, { recursive: true, force: true });
  });

  it("kill -9 crash scenario: orphan .tmp with no .gz is gzipped and removed", async () => {
    const day = "2026-04-20";
    const tmpName = `${NDJSON}.${day}.tmp`;
    const tmpPath = join(logDir, tmpName);
    const gzPath = join(logDir, `${NDJSON}.${day}.gz`);
    const payload = 'line1\n{"event":"seed","n":1}\n';
    await writeFile(tmpPath, payload, "utf8");

    assert.ok(existsSync(tmpPath));
    assert.ok(!existsSync(gzPath));

    await __recoverOrphanRotationsForTest(dir);

    assert.ok(!existsSync(tmpPath), ".tmp should be removed after recovery");
    assert.ok(existsSync(gzPath), ".gz should be created by recovery");
    const decoded = gunzipSync(await readFile(gzPath)).toString("utf8");
    assert.equal(decoded, payload);
  });

  it("already-completed scenario: .tmp + existing .gz → .tmp deleted, .gz untouched", async () => {
    const day = "2026-04-19";
    const tmpName = `${NDJSON}.${day}.tmp`;
    const tmpPath = join(logDir, tmpName);
    const gzPath = join(logDir, `${NDJSON}.${day}.gz`);
    const realPayload = "already-archived\n";
    const gzBytes = gzipSync(Buffer.from(realPayload, "utf8"));
    await writeFile(gzPath, gzBytes);
    await writeFile(tmpPath, "stale-duplicate-should-not-win\n", "utf8");

    await __recoverOrphanRotationsForTest(dir);

    assert.ok(!existsSync(tmpPath), ".tmp must be deleted when .gz already exists");
    assert.ok(existsSync(gzPath));
    const onDisk = await readFile(gzPath);
    assert.deepEqual(Buffer.from(onDisk), Buffer.from(gzBytes), ".gz content must be untouched");
  });

  it("idempotent: calling recovery twice on orphan is a no-op on second call", async () => {
    const day = "2026-04-18";
    const tmpName = `${NDJSON}.${day}.tmp`;
    const tmpPath = join(logDir, tmpName);
    const gzPath = join(logDir, `${NDJSON}.${day}.gz`);
    const payload = "idempotent-line\n";
    await writeFile(tmpPath, payload, "utf8");

    await __recoverOrphanRotationsForTest(dir);
    assert.ok(existsSync(gzPath));
    const firstBytes = await readFile(gzPath);

    await __recoverOrphanRotationsForTest(dir);
    assert.ok(!existsSync(tmpPath));
    assert.ok(existsSync(gzPath));
    const secondBytes = await readFile(gzPath);
    assert.deepEqual(
      Buffer.from(firstBytes),
      Buffer.from(secondBytes),
      ".gz bytes must be stable across repeated recovery calls",
    );
  });

  it("recovery runs before early-return: normal logParadius triggers it with no active ndjson", async () => {
    const day = "2026-04-17";
    const tmpPath = join(logDir, `${NDJSON}.${day}.tmp`);
    const gzPath = join(logDir, `${NDJSON}.${day}.gz`);
    const orphan = '{"event":"before-crash","n":1}\n';
    await writeFile(tmpPath, orphan, "utf8");

    await logParadius(dir, { event: "after-recover", n: 2 });

    assert.ok(!existsSync(tmpPath), ".tmp orphan must be finalized");
    assert.ok(existsSync(gzPath), ".gz produced by recovery");
    const decoded = gunzipSync(await readFile(gzPath)).toString("utf8");
    assert.equal(decoded, orphan, "rotated data must be preserved, not lost");

    const active = join(logDir, NDJSON);
    const activeBody = await readFile(active, "utf8");
    assert.ok(activeBody.includes("after-recover"));
  });

  it("normal rotation path still works end-to-end (size-based)", async () => {
    process.env.PARADIUS_TEST_NDJSON_MAX_BYTES = "200";
    const nd = join(logDir, NDJSON);
    const seed = JSON.stringify({ ts: new Date().toISOString(), event: "seed", n: 1 });
    await writeFile(nd, `${seed}\n${"x".repeat(250)}\n`, "utf8");

    await logParadius(dir, { event: "after-rotate", n: 2 });

    const files = await readdir(logDir);
    const gzFiles = files.filter((f) => f.endsWith(".gz"));
    assert.ok(gzFiles.length >= 1, "expected at least one .gz after rotation");
    const inner = gunzipSync(await readFile(join(logDir, gzFiles[0]))).toString("utf8");
    assert.ok(inner.includes('"event":"seed"'));

    const activeBody = await readFile(nd, "utf8");
    assert.ok(activeBody.includes("after-rotate"));
    assert.ok(!activeBody.includes('"event":"seed"'), "active ndjson must be reset");

    const lingeringTmp = files.filter((f) => f.endsWith(".tmp"));
    assert.equal(lingeringTmp.length, 0, "no .tmp should remain after normal rotation");
  });

  it("force-rotate via test hook archives active data into .gz", async () => {
    const nd = join(logDir, NDJSON);
    await writeFile(nd, '{"event":"pre-force"}\n', "utf8");
    await __triggerRotateForTest(dir);
    const files = await readdir(logDir);
    const gzFiles = files.filter((f) => f.endsWith(".gz"));
    assert.equal(gzFiles.length, 1);
    const inner = gunzipSync(await readFile(join(logDir, gzFiles[0]))).toString("utf8");
    assert.ok(inner.includes("pre-force"));
  });
});

describe("diskSweep rotation .tmp backstop", () => {
  let cwd;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-sweep-rot-"));
    await mkdir(join(cwd, ".cursor-session", "logs-test"), { recursive: true });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("sweeps rotation-style .tmp older than 7d with no .gz sibling", async () => {
    const { diskSweep } = await import("../../dist/lib/disk-sweep.mjs");
    const logDir = join(cwd, ".cursor-session", "logs-test");
    const old = join(logDir, `${NDJSON}.2024-01-01.tmp`);
    await writeFile(old, "ancient\n", "utf8");
    const oldTime = new Date(Date.now() - 10 * 24 * 60 * 60_000);
    await utimes(old, oldTime, oldTime);

    const fresh = join(logDir, `${NDJSON}.2026-04-19.tmp`);
    await writeFile(fresh, "recent\n", "utf8");

    const result = await diskSweep(cwd);
    const remaining = await readdir(logDir);
    assert.ok(!remaining.includes(`${NDJSON}.2024-01-01.tmp`), "old dead tmp should be swept");
    assert.ok(remaining.includes(`${NDJSON}.2026-04-19.tmp`), "fresh tmp must NOT be swept");
    assert.ok(result.removedTmp >= 1);
  });

  it("does NOT sweep rotation-style .tmp when .gz sibling exists, even if old", async () => {
    const { diskSweep } = await import("../../dist/lib/disk-sweep.mjs");
    const logDir = join(cwd, ".cursor-session", "logs-test");
    const tmpFile = join(logDir, `${NDJSON}.2024-01-01.tmp`);
    const gzFile = join(logDir, `${NDJSON}.2024-01-01.gz`);
    await writeFile(tmpFile, "ancient\n", "utf8");
    await writeFile(gzFile, gzipSync(Buffer.from("ancient\n", "utf8")));
    const oldTime = new Date(Date.now() - 10 * 24 * 60 * 60_000);
    await utimes(tmpFile, oldTime, oldTime);

    await diskSweep(cwd);
    const remaining = await readdir(logDir);
    // .tmp with live .gz sibling is the logger's responsibility, not sweep's.
    assert.ok(remaining.includes(`${NDJSON}.2024-01-01.tmp`));
    assert.ok(remaining.includes(`${NDJSON}.2024-01-01.gz`));
  });

  it("still sweeps legacy atomic-write .tmp-PID-HEX files", async () => {
    const { diskSweep } = await import("../../dist/lib/disk-sweep.mjs");
    const sess = join(cwd, ".cursor-session", "sess-x");
    await mkdir(sess, { recursive: true });
    const a = join(sess, "budget.json.tmp-12345-abcd");
    await writeFile(a, "x");
    const oldTime = new Date(Date.now() - 20 * 60_000);
    await utimes(a, oldTime, oldTime);
    await diskSweep(cwd);
    const files = await readdir(sess);
    assert.ok(!files.includes("budget.json.tmp-12345-abcd"));
  });
});
