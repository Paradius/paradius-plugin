import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { __triggerRotateForTest, logParadius } from "../../dist/lib/logger.mjs";

async function countNdjsonLines(logDir) {
  const files = await readdir(logDir);
  let total = 0;
  for (const f of files) {
    const full = join(logDir, f);
    if (f === "paradius.ndjson") {
      const body = await readFile(full, "utf8");
      total += body.split("\n").filter((l) => l.trim().length > 0).length;
    } else if (f.endsWith(".gz")) {
      const inner = gunzipSync(await readFile(full)).toString("utf8");
      total += inner.split("\n").filter((l) => l.trim().length > 0).length;
    }
  }
  return total;
}

test("concurrent appenders + rotate lose zero lines", async () => {
  const cwd = join(tmpdir(), `pdx-rot-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/logs-test"), { recursive: true });
  const N = 50;
  const writers = Array.from({ length: N }, (_, i) =>
    logParadius(cwd, { event: `e${String(i)}`, seq: i }),
  );
  const r = __triggerRotateForTest(cwd);
  await Promise.all([...writers, r]);
  const total = await countNdjsonLines(join(cwd, ".cursor-session/logs-test"));
  assert.equal(
    total,
    N,
    `expected ${String(N)} total lines across ndjson+gz, got ${String(total)}`,
  );
  await rm(cwd, { recursive: true });
});
