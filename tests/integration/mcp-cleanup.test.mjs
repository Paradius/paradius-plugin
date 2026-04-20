import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { killAllSpawned, trackChild } from "../../dist/dispatcher/spawn.mjs";

const HARNESS = fileURLToPath(new URL("../fixtures/mcp-cleanup-harness.mjs", import.meta.url));

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err?.code === "ESRCH") return false;
    if (err?.code === "EPERM") return true;
    throw err;
  }
}

async function waitUntil(predicate, timeoutMs = 2000, pollMs = 25) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return false;
}

describe("spawn cleanup registry (unit)", () => {
  it("killAllSpawned stops a detached child", async () => {
    if (process.platform === "win32") return;
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e9)"], {
      detached: true,
      stdio: "ignore",
    });
    trackChild(child);
    assert.ok(child.pid);
    killAllSpawned("SIGTERM");
    const [code, signal] = await once(child, "exit");
    assert.ok(code !== 0 || signal === "SIGTERM" || signal === "SIGKILL");
  });
});

describe("mcp server signal → child cleanup (integration)", () => {
  let harness;
  let childPid;

  afterEach(async () => {
    if (harness && harness.exitCode === null) {
      harness.kill("SIGKILL");
      await once(harness, "exit").catch(() => {});
    }
    if (childPid && isAlive(childPid)) {
      try {
        process.kill(-childPid, "SIGKILL");
      } catch {
        try {
          process.kill(childPid, "SIGKILL");
        } catch {
          /* already gone */
        }
      }
    }
    harness = undefined;
    childPid = undefined;
  });

  it("SIGTERM to harness kills the tracked detached child", async () => {
    if (process.platform === "win32") return;
    harness = spawn(process.execPath, [HARNESS], { stdio: ["ignore", "pipe", "inherit"] });

    let stdoutBuf = "";
    harness.stdout.on("data", (c) => {
      stdoutBuf += String(c);
    });

    const gotPid = await waitUntil(() => /CHILD_PID=(\d+)/.test(stdoutBuf), 2000);
    assert.ok(gotPid, `harness never printed CHILD_PID (stdout="${stdoutBuf}")`);
    childPid = Number(stdoutBuf.match(/CHILD_PID=(\d+)/)[1]);
    assert.ok(isAlive(childPid), `child ${childPid} should be alive after spawn`);

    harness.kill("SIGTERM");
    await once(harness, "exit");

    const died = await waitUntil(() => !isAlive(childPid), 2000);
    assert.ok(died, `child ${childPid} still alive 2s after harness SIGTERM`);
  });

  it("SIGINT to harness also kills the tracked detached child", async () => {
    if (process.platform === "win32") return;
    harness = spawn(process.execPath, [HARNESS], { stdio: ["ignore", "pipe", "inherit"] });
    let stdoutBuf = "";
    harness.stdout.on("data", (c) => {
      stdoutBuf += String(c);
    });
    const gotPid = await waitUntil(() => /CHILD_PID=(\d+)/.test(stdoutBuf), 2000);
    assert.ok(gotPid);
    childPid = Number(stdoutBuf.match(/CHILD_PID=(\d+)/)[1]);

    harness.kill("SIGINT");
    await once(harness, "exit");

    const died = await waitUntil(() => !isAlive(childPid), 2000);
    assert.ok(died, `child ${childPid} still alive after harness SIGINT`);
  });
});
