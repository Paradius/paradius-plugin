import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { atomicWrite, withFileLock } from "../../dist/lib/atomic-write.mjs";

describe("atomicWrite", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-atomic-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes target and leaves no tmp files after success", async () => {
    const target = join(dir, "out.json");
    await atomicWrite(target, '{"x":1}\n');
    const names = await readdir(dir);
    assert.ok(names.includes("out.json"));
    assert.ok(!names.some((n) => n.includes(".tmp-")), `unexpected tmp: ${names.join(",")}`);
    assert.equal(await readFile(target, "utf8"), '{"x":1}\n');
  });
});

describe("withFileLock", () => {
  let dir;
  let lockFile;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-lock-"));
    lockFile = join(dir, "budget.json.lock");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("serializes concurrent callbacks so shared counter reaches 20", async () => {
    let counter = 0;
    await Promise.all(
      Array.from({ length: 20 }, () =>
        withFileLock(lockFile, async () => {
          const v = counter;
          await new Promise((r) => setImmediate(r));
          counter = v + 1;
        }),
      ),
    );
    assert.equal(counter, 20);
  });

  it("throws after maxAttempts when lock is held", async () => {
    await writeFile(lockFile, "stale", "utf8");
    await assert.rejects(
      () => withFileLock(lockFile, async () => {}, { maxAttempts: 5, retryMs: 1 }),
      (err) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /could not acquire/);
        return true;
      },
    );
  });
});
