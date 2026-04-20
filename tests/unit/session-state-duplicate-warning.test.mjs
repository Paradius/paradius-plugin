import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { warnIfSessionIdShared } from "../../dist/lib/session-state.mjs";

test("warnIfSessionIdShared detects a lock file from another live PID", async () => {
  const sleeper = spawn("sleep", ["30"], { stdio: "ignore" });
  const otherPid = sleeper.pid;
  assert.ok(otherPid !== undefined);
  const cwd = join(tmpdir(), `paradius-s9-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session", "sess-dup"), { recursive: true });
  await writeFile(
    join(cwd, ".cursor-session", "sess-dup", ".live.lock"),
    JSON.stringify({ pid: otherPid, started_at: new Date().toISOString() }),
  );
  const warn = await warnIfSessionIdShared("sess-dup", cwd, { selfPid: process.pid });
  assert.equal(warn, true);
  try {
    sleeper.kill("SIGKILL");
  } catch {
    /* sandbox may block SIGKILL; sleeper is reaped when parent exits */
  }
  await rm(cwd, { recursive: true });
});

test("warnIfSessionIdShared does not warn when the lock file is our own pid", async () => {
  const cwd = join(tmpdir(), `paradius-s9b-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session", "sess-dup"), { recursive: true });
  await writeFile(
    join(cwd, ".cursor-session", "sess-dup", ".live.lock"),
    JSON.stringify({ pid: process.pid, started_at: new Date().toISOString() }),
  );
  const warn = await warnIfSessionIdShared("sess-dup", cwd, { selfPid: process.pid });
  assert.equal(warn, false);
  await rm(cwd, { recursive: true });
});
