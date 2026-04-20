import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { withFileLock } from "../../dist/lib/file-lock.mjs";

describe("withFileLock", () => {
  let dir;
  let baseFile;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-lock-"));
    baseFile = join(dir, "counter.json");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("serializes 100 concurrent writes so counter reaches 100", async () => {
    let counter = 0;
    await Promise.all(
      Array.from({ length: 100 }, () =>
        withFileLock(
          baseFile,
          async () => {
            const v = counter;
            await new Promise((r) => setImmediate(r));
            counter = v + 1;
          },
          { maxAttempts: 600, retryMs: 5 },
        ),
      ),
    );
    assert.equal(counter, 100);
  });

  it("throws after maxAttempts when lock file exists", async () => {
    const sleeper = spawn("sleep", ["30"], { stdio: "ignore" });
    const pid = sleeper.pid;
    assert.ok(pid !== undefined);
    await writeFile(
      `${baseFile}.lock`,
      JSON.stringify({
        version: 1,
        pid,
        hostname: hostname(),
        acquired_at: new Date().toISOString(),
      }),
      "utf8",
    );
    await assert.rejects(
      () => withFileLock(baseFile, async () => {}, { maxAttempts: 5, retryMs: 1 }),
      (err) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /could not acquire/);
        return true;
      },
    );
    // Best-effort cleanup — sandboxed environments may reject SIGKILL with
    // EACCES. The sleeper will be reaped when the test worker exits.
    try {
      sleeper.kill("SIGKILL");
    } catch {
      /* sandbox blocked kill; fine */
    }
  });

  it("unlinks lock after fn completes", async () => {
    await withFileLock(baseFile, async () => {
      await writeFile(baseFile, "1", "utf8");
    });
    const names = await readdir(dir);
    assert.ok(!names.some((n) => n.endsWith(".lock")));
    assert.equal(await readFile(baseFile, "utf8"), "1");
  });
});
