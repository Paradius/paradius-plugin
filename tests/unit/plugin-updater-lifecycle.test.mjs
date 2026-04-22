import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runPluginUpdaterLifecycle } from "../../dist/roles/plugin-updater/index.mjs";

const noopReadStatus = async () => "";

describe("plugin-updater lifecycle (validator-only)", () => {
  it("happy path runs validation in order and never invokes git mutations", async () => {
    const pnpmScripts = [];
    const gitCalls = [];
    const pnpm = async (script) => {
      pnpmScripts.push(script);
      return { ok: true, output: script };
    };
    const readStatus = async (args) => {
      gitCalls.push(args.join(" "));
      return " M src/foo.ts\n?? bar.txt\n";
    };

    const result = await runPluginUpdaterLifecycle({
      sessionId: "sess",
      dispatchId: "disp",
      env: { PARADIUS_DEV_REPO: "/dev/repo" },
      pnpm,
      readStatus,
    });

    assert.equal(result.ok, true);
    assert.match(result.message, /Validation passed at \/dev\/repo/);
    assert.match(result.message, /pnpm test, pnpm build, pnpm paradius-doctor/);
    assert.match(result.message, /Worktree has 2 pending changes/);
    assert.match(result.message, /commit\/push manually/);

    assert.deepEqual(pnpmScripts, ["test", "build", "paradius-doctor"]);
    // Read-only `git status --porcelain` is allowed; nothing else.
    assert.deepEqual(
      gitCalls,
      ["-C /dev/repo status --porcelain"],
      `unexpected git calls: ${gitCalls.join(" | ")}`,
    );
  });

  it("clean worktree reports no pending changes and no promote hint", async () => {
    const result = await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      pnpm: async () => ({ ok: true, output: "" }),
      readStatus: async () => "",
    });

    assert.equal(result.ok, true);
    assert.match(result.message, /Worktree clean\./);
    assert.match(result.message, /nothing to promote/);
  });

  it("validation failure surfaces the failing script and leaves worktree untouched", async () => {
    const result = await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      pnpm: async (script) =>
        script === "test"
          ? { ok: false, output: "fail", error: "tests failed" }
          : { ok: true, output: "" },
      readStatus: noopReadStatus,
    });

    assert.equal(result.ok, false);
    assert.match(result.message, /Failed at step validate/);
    assert.match(result.message, /tests failed/);
    assert.match(result.message, /uncommitted work was left in place/);
  });

  it("build failure after passing test stops before doctor", async () => {
    const calls = [];
    const result = await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      pnpm: async (script) => {
        calls.push(script);
        if (script === "test") return { ok: true, output: "" };
        if (script === "build")
          return { ok: false, output: "esbuild error", error: "build failed" };
        return { ok: true, output: "" };
      },
      readStatus: noopReadStatus,
    });

    assert.equal(result.ok, false);
    assert.match(result.message, /Failed at step validate/);
    assert.deepEqual(calls, ["test", "build"]);
  });

  it("work step failure short-circuits before validation", async () => {
    let pnpmCalled = 0;
    const result = await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      work: async () => ({ ok: false, output: "could not write file", error: "EACCES" }),
      pnpm: async () => {
        pnpmCalled += 1;
        return { ok: true, output: "" };
      },
      readStatus: noopReadStatus,
    });

    assert.equal(result.ok, false);
    assert.match(result.message, /Failed at step work/);
    assert.match(result.message, /EACCES/);
    assert.equal(pnpmCalled, 0);
  });
});
