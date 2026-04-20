import assert from "node:assert/strict";
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { withFileLock } from "../../dist/lib/file-lock.mjs";

test("breaks lock held by non-existent PID on same host", async () => {
  const cwd = join(tmpdir(), `pdx-fl-${Date.now()}-${Math.random()}`);
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid: 999_999_999,
      hostname: hostname(),
      acquired_at: new Date().toISOString(),
      nonce: "deadbeefdeadbeef",
    }),
  );
  let ran = false;
  await withFileLock(target, async () => {
    ran = true;
  });
  assert.equal(ran, true);
  await rm(cwd, { recursive: true });
});

test("does NOT break live-PID lock on same host even if older than staleAfterMs (P0-2)", async () => {
  const cwd = join(tmpdir(), `pdx-fl2-${Date.now()}-${Math.random()}`);
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  // Payload with acquired_at 10 min ago but PID alive (us). Old code would steal; new code must not.
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid: process.pid,
      hostname: hostname(),
      acquired_at: new Date(Date.now() - 10 * 60_000).toISOString(),
      nonce: "aaaaaaaaaaaaaaaa",
    }),
  );
  await assert.rejects(
    () =>
      withFileLock(target, async () => "x", {
        maxAttempts: 2,
        retryMs: 10,
        staleAfterMs: 5 * 60_000,
      }),
    /could not acquire/,
  );
  await access(lockPath);
  await rm(cwd, { recursive: true });
});

test("does NOT break lock held by our own live PID (recursive call scenario)", async () => {
  const cwd = join(tmpdir(), `pdx-fl3-${Date.now()}-${Math.random()}`);
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid: process.pid,
      hostname: hostname(),
      acquired_at: new Date().toISOString(),
      nonce: "bbbbbbbbbbbbbbbb",
    }),
  );
  await assert.rejects(
    () =>
      withFileLock(target, async () => "x", { maxAttempts: 2, retryMs: 10, staleAfterMs: 60_000 }),
    /could not acquire/,
  );
  await access(lockPath);
  await rm(cwd, { recursive: true });
});
