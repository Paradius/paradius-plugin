import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const WORKER = join(ROOT, "tests/fixtures/logger-concurrent-worker.mjs");
const WORKERS = 10;
const LINES_PER_WORKER = 200;

function runWorker(cwd, workerId, n) {
  return new Promise((resolve, reject) => {
    const p = spawn("node", [WORKER, cwd, String(workerId), String(n)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let err = "";
    p.stderr.on("data", (c) => {
      err += String(c);
    });
    p.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`worker ${workerId} exit ${code}: ${err}`)),
    );
    p.on("error", reject);
  });
}

describe("logParadius concurrent append", () => {
  let dir;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-concurrent-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it(`10 procs × 200 lines = ${WORKERS * LINES_PER_WORKER} rows, no corruption`, async () => {
    const jobs = [];
    for (let w = 0; w < WORKERS; w++) jobs.push(runWorker(dir, w, LINES_PER_WORKER));
    await Promise.all(jobs);

    const nd = join(dir, ".cursor-session", "logs-test", "paradius.ndjson");
    const raw = await readFile(nd, "utf8");
    const lines = raw.trim().split("\n");
    assert.equal(
      lines.length,
      WORKERS * LINES_PER_WORKER,
      "expected every worker line to land without loss",
    );

    const seen = new Map();
    for (const line of lines) {
      const j = JSON.parse(line);
      assert.equal(j.event, "concurrent.append");
      assert.match(j.ts, /^\d{4}-\d{2}-\d{2}T/);
      assert.equal(typeof j.workerId, "string");
      assert.equal(typeof j.i, "number");
      const key = `${j.workerId}:${j.i}`;
      assert.ok(!seen.has(key), `duplicate row ${key}`);
      seen.set(key, true);
    }

    const byWorker = new Map();
    for (const line of lines) {
      const j = JSON.parse(line);
      const list = byWorker.get(j.workerId) ?? [];
      list.push(j.i);
      byWorker.set(j.workerId, list);
    }
    for (const [wid, seq] of byWorker) {
      assert.equal(seq.length, LINES_PER_WORKER, `worker ${wid} lost lines`);
      for (let k = 0; k < seq.length; k++) {
        assert.equal(seq[k], k, `worker ${wid} out-of-order at index ${k}`);
      }
    }
  });
});
