import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runPluginUpdaterLifecycle } from "../../dist/roles/plugin-updater/index.mjs";

test("on success, lifecycle drops the stash entry it created", async () => {
  const repo = join(tmpdir(), `pu-st-${Date.now()}`);
  await mkdir(join(repo, ".git"), { recursive: true });
  const calls = [];
  const runGit = async (args) => {
    calls.push(args.join(" "));
  };
  const pnpm = async () => ({ ok: true, output: "pass" });
  const stashList = async () =>
    `stash@{0}: On main: paradius-updater:s1:d1
stash@{1}: On main: unrelated
`;
  const r = await runPluginUpdaterLifecycle({
    sessionId: "s1",
    dispatchId: "d1",
    env: { PARADIUS_DEV_REPO: repo },
    runGit,
    pnpm,
    stashList,
    readHeadSha: async () => "cafebabecafebabecafebabecafebabecafebabe",
  });
  assert.equal(r.ok, true);
  const drops = calls.filter((c) => /stash drop stash@\{0\}/.test(c));
  assert.equal(
    drops.length,
    1,
    `expected 1 stash drop stash@{0}, got ${drops.length}: ${calls.join(" | ")}`,
  );
  await rm(repo, { recursive: true, force: true });
});
