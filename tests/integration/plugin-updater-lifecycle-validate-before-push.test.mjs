import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runPluginUpdaterLifecycle } from "../../dist/roles/plugin-updater/index.mjs";

test("lifecycle does NOT push when stepValidate fails", async () => {
  const repo = join(tmpdir(), `pu-val-${Date.now()}`);
  await mkdir(join(repo, ".git"), { recursive: true });
  const gitCalls = [];
  const runGit = async (args) => {
    gitCalls.push(args.join(" "));
  };
  const pnpm = async (script) => ({ ok: script !== "test", output: `${script} ran` });
  const r = await runPluginUpdaterLifecycle({
    sessionId: "s1",
    dispatchId: "d1",
    env: { PARADIUS_DEV_REPO: repo },
    runGit,
    pnpm,
    stashList: async () => "",
  });
  assert.equal(r.ok, false);
  assert.match(r.message, /Failed at step validate/);
  const remotePushes = gitCalls.filter((c) => c.includes("push origin main"));
  assert.deepEqual(remotePushes, [], `unexpected remote git push: ${remotePushes.join(", ")}`);
  await rm(repo, { recursive: true, force: true });
});

test("lifecycle pushes only after stepValidate succeeds", async () => {
  const repo = join(tmpdir(), `pu-val2-${Date.now()}`);
  await mkdir(join(repo, ".git"), { recursive: true });
  const gitCalls = [];
  const runGit = async (args) => {
    gitCalls.push(args.join(" "));
  };
  const pnpm = async () => ({ ok: true, output: "pass" });
  const r = await runPluginUpdaterLifecycle({
    sessionId: "s2",
    dispatchId: "d2",
    env: { PARADIUS_DEV_REPO: repo },
    runGit,
    pnpm,
    stashList: async () => "",
    readHeadSha: async () => "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
  });
  assert.equal(r.ok, true);
  const push = gitCalls.find((c) => c.includes("push origin main"));
  assert.ok(push, "push origin main must occur on success");
  await rm(repo, { recursive: true, force: true });
});
