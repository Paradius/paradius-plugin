import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { killAllSpawned, trackChild } from "../../dist/dispatcher/spawn.mjs";
import { canDeliverSignals } from "../helpers/can-deliver-signals.mjs";

const HARNESS = fileURLToPath(new URL("../fixtures/mcp-cleanup-harness.mjs", import.meta.url));

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // Only ESRCH proves the process is dead. EPERM, EACCES (sandbox/seccomp),
    // or any other errno means "cannot confirm death" — treat as alive.
    return err?.code !== "ESRCH";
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
  it("killAllSpawned stops a detached child", async (t) => {
    if (process.platform === "win32") return;
    if (!canDeliverSignals()) {
      t.skip("signal delivery blocked by sandbox; cannot exercise SIGTERM cleanup");
      return;
    }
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
      try {
        harness.kill("SIGKILL");
      } catch {
        /* sandbox blocked kill; harness is reaped when worker exits */
      }
      await once(harness, "exit").catch(() => {});
    }
    if (childPid && isAlive(childPid)) {
      try {
        process.kill(-childPid, "SIGKILL");
      } catch {
        try {
          process.kill(childPid, "SIGKILL");
        } catch {
          /* already gone or sandbox-blocked */
        }
      }
    }
    harness = undefined;
    childPid = undefined;
  });

  it("SIGTERM to harness kills the tracked detached child", async (t) => {
    if (process.platform === "win32") return;
    if (!canDeliverSignals()) {
      t.skip("signal delivery blocked by sandbox; cannot assert SIGTERM propagation");
      return;
    }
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

  it("SIGINT to harness also kills the tracked detached child", async (t) => {
    if (process.platform === "win32") return;
    if (!canDeliverSignals()) {
      t.skip("signal delivery blocked by sandbox; cannot assert SIGINT propagation");
      return;
    }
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
