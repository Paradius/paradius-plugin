import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runPluginUpdaterLifecycle } from "../../dist/roles/plugin-updater/index.mjs";

describe("plugin-updater lifecycle", () => {
  it("happy path emits git and pnpm commands in order", async () => {
    const gitCalls = [];
    const pnpmScripts = [];
    const stashLists = [];

    const runGit = async (args) => {
      gitCalls.push(args.join(" "));
    };
    const stashList = async () => {
      stashLists.push("list");
      return "";
    };
    const pnpm = async (script) => {
      pnpmScripts.push(script);
      return { ok: true, output: script };
    };

    const result = await runPluginUpdaterLifecycle({
      sessionId: "sess",
      dispatchId: "disp",
      env: { PARADIUS_DEV_REPO: "/dev/repo", PARADIUS_UPSTREAM_URL: "git@x:y.git" },
      runGit,
      stashList,
      pnpm,
      readHeadSha: async () => "abc123",
    });

    assert.equal(result.ok, true);
    assert.match(result.message, /Ready to promote/);
    assert.match(result.message, /abc123/);
    assert.match(result.message, /paradius-install/);

    assert.ok(gitCalls.some((c) => c.includes("clone") || c.includes("pull")));
    assert.ok(
      gitCalls.some((c) => c.includes("stash push") && c.includes("paradius-updater:sess:disp")),
    );
    assert.ok(gitCalls.some((c) => c.includes("stash pop")));
    assert.ok(gitCalls.some((c) => c.includes("commit")));
    assert.ok(gitCalls.some((c) => c.includes("push origin main")));

    assert.deepEqual(pnpmScripts, ["test", "build", "paradius-doctor"]);
    assert.ok(stashLists.length >= 1);
  });

  it("validation failure skips stash pop and commit", async () => {
    const gitCalls = [];
    const runGit = async (args) => {
      gitCalls.push(args.join(" "));
    };

    const result = await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      runGit,
      stashList: async () => "",
      pnpm: async (script) => {
        if (script === "test") {
          return { ok: false, output: "fail", error: "tests failed" };
        }
        return { ok: true, output: "" };
      },
    });

    assert.equal(result.ok, false);
    assert.match(result.message, /validate/);
    assert.equal(
      gitCalls.some((c) => c.includes("stash pop")),
      false,
    );
    assert.equal(
      gitCalls.some((c) => c.includes("commit")),
      false,
    );
  });

  it("build failure after passing test stops before finalize", async () => {
    const gitCalls = [];
    const runGit = async (args) => {
      gitCalls.push(args.join(" "));
    };

    const result = await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      runGit,
      stashList: async () => "",
      pnpm: async (script) => {
        if (script === "test") return { ok: true, output: "" };
        if (script === "build")
          return { ok: false, output: "esbuild error", error: "build failed" };
        return { ok: true, output: "" };
      },
    });

    assert.equal(result.ok, false);
    assert.match(result.message, /validate/);
    assert.equal(
      gitCalls.some((c) => c.includes("stash pop")),
      false,
    );
  });

  it("skips duplicate stash when marker already in stash list", async () => {
    let stashPushCount = 0;
    const runGit = async (args) => {
      if (args.includes("stash") && args.includes("push")) stashPushCount += 1;
    };

    await runPluginUpdaterLifecycle({
      sessionId: "s",
      dispatchId: "d",
      env: { PARADIUS_DEV_REPO: "/r" },
      runGit,
      stashList: async () => "stash@{0}: On main: paradius-updater:s:d\n",
      pnpm: async () => ({ ok: true, output: "" }),
    });

    assert.equal(stashPushCount, 0);
  });
});
