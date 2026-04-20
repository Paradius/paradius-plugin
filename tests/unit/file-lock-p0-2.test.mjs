import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { withFileLock } from "../../dist/lib/file-lock.mjs";

function tmp(label) {
  return join(tmpdir(), `pdx-p0-2-${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
}

/** Proxy for "reliably dead PID" without racing a spawned child. */
const DEAD_PID = 999_999_999;

test("P0-2: live holder past old 60s threshold is NOT broken", async () => {
  // Pre P0-2, default staleAfterMs=60s and age=120s would steal the lock.
  // After P0-2, live PID on same host always wins regardless of age.
  const cwd = tmp("live-past-60s");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  const payload = {
    version: 1,
    pid: process.pid,
    hostname: hostname(),
    acquired_at: new Date(Date.now() - 120_000).toISOString(),
    nonce: "11111111aaaaaaaa",
  };
  await writeFile(lockPath, JSON.stringify(payload));

  await assert.rejects(
    () => withFileLock(target, async () => "x", { maxAttempts: 3, retryMs: 5 }),
    /could not acquire/,
  );
  // Lock must still be intact and untouched.
  const raw = await readFile(lockPath, "utf8");
  const current = JSON.parse(raw);
  assert.equal(current.nonce, payload.nonce);
  assert.equal(current.pid, payload.pid);
  await rm(cwd, { recursive: true });
});

test("P0-2: dead holder is broken immediately, even at young age", async () => {
  const cwd = tmp("dead-young");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid: DEAD_PID,
      hostname: hostname(),
      acquired_at: new Date(Date.now() - 2_000).toISOString(),
      nonce: "22222222bbbbbbbb",
    }),
  );
  let ran = false;
  await withFileLock(target, async () => {
    ran = true;
  });
  assert.equal(ran, true);
  await rm(cwd, { recursive: true });
});

test("P0-2: different-host lock NOT broken while young (age < TTL)", async () => {
  const cwd = tmp("foreign-young");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid: 1, // PID we can't probe on another host
      hostname: `not-${hostname()}`,
      acquired_at: new Date(Date.now() - 30_000).toISOString(),
      nonce: "33333333cccccccc",
    }),
  );
  await assert.rejects(
    () =>
      withFileLock(target, async () => "x", {
        maxAttempts: 2,
        retryMs: 5,
        staleAfterMs: 600_000,
      }),
    /could not acquire/,
  );
  await access(lockPath);
  await rm(cwd, { recursive: true });
});

test("P0-2: different-host lock IS broken after TTL", async () => {
  const cwd = tmp("foreign-old");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;
  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid: 1,
      hostname: `not-${hostname()}`,
      acquired_at: new Date(Date.now() - 700_000).toISOString(),
      nonce: "44444444dddddddd",
    }),
  );
  let ran = false;
  await withFileLock(
    target,
    async () => {
      ran = true;
    },
    { maxAttempts: 3, retryMs: 5, staleAfterMs: 600_000 },
  );
  assert.equal(ran, true);
  await rm(cwd, { recursive: true });
});

test("P0-2: finally does NOT unlink after lock was stolen mid-flight", async () => {
  const cwd = tmp("stolen-midflight");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;

  const stolenPayload = {
    version: 1,
    pid: process.pid,
    hostname: hostname(),
    acquired_at: new Date().toISOString(),
    nonce: "55555555eeeeeeee-stolen",
  };

  await withFileLock(target, async () => {
    // Simulate another writer replacing our lock payload while fn is running.
    await writeFile(lockPath, JSON.stringify(stolenPayload));
  });

  // Lock file must still exist with the "stolen" payload intact.
  const raw = await readFile(lockPath, "utf8");
  const current = JSON.parse(raw);
  assert.equal(current.nonce, stolenPayload.nonce);
  await rm(cwd, { recursive: true });
});

test("P0-2: legacy-style payload (no nonce) left in place by finally", async () => {
  // If the on-disk payload at release time has no nonce (pre-P0-2 format),
  // we cannot prove ownership, so we must NOT unlink.
  const cwd = tmp("legacy-no-nonce");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;

  const legacyPayload = {
    version: 1,
    pid: process.pid,
    hostname: hostname(),
    acquired_at: new Date().toISOString(),
  };

  await withFileLock(target, async () => {
    // Mid-flight, something overwrites our lock with a no-nonce payload.
    await writeFile(lockPath, JSON.stringify(legacyPayload));
  });

  const raw = await readFile(lockPath, "utf8");
  const current = JSON.parse(raw);
  assert.equal(current.nonce, undefined);
  await rm(cwd, { recursive: true });
});

test("P0-2: dead short-lived child's lock is broken immediately", async () => {
  const cwd = tmp("dead-child");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;

  // Spawn a child that exits on its own instead of relying on SIGKILL.
  // Sandboxed environments (Cursor agent sandbox, seccomp, bubblewrap) can
  // block `child.kill()` with EACCES even for our own direct child, which
  // would mask the real assertion (dead-pid lock gets broken).
  const child = spawn(process.execPath, ["-e", "process.exit(0)"], {
    stdio: "ignore",
  });
  const pid = child.pid;
  assert.ok(pid !== undefined);
  await new Promise((resolve) => child.once("exit", resolve));

  await writeFile(
    lockPath,
    JSON.stringify({
      version: 1,
      pid,
      hostname: hostname(),
      acquired_at: new Date().toISOString(),
      nonce: "66666666ffffffff",
    }),
  );

  let ran = false;
  await withFileLock(target, async () => {
    ran = true;
  });
  assert.equal(ran, true);
  await rm(cwd, { recursive: true });
});

test("P0-2: normal acquire-release cleans up its own lock file", async () => {
  const cwd = tmp("clean-release");
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const lockPath = `${target}.lock`;

  await withFileLock(target, async () => {
    // Confirm our own payload has a nonce while we hold the lock.
    const raw = await readFile(lockPath, "utf8");
    const current = JSON.parse(raw);
    assert.equal(current.pid, process.pid);
    assert.ok(typeof current.nonce === "string" && current.nonce.length >= 8);
  });

  await assert.rejects(() => access(lockPath));
  await rm(cwd, { recursive: true });
});
