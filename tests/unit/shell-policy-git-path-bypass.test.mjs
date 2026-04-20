import assert from "node:assert/strict";
import { test } from "node:test";
import { decideShellMutatorPolicy } from "../../dist/lib/shell-mutator-policy.mjs";

test("plugin-updater cannot commit into /elsewhere via git -C", () => {
  const env = {
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: "plugin-updater",
    PARADIUS_DEV_REPO: "/home/x/.paradius/dev-repo",
  };
  const d = decideShellMutatorPolicy(
    { command: "git -C /elsewhere commit -am pwn", cwd: "/home/x/.paradius/dev-repo" },
    env,
  );
  assert.equal(d.permission, "deny");
});

test("plugin-updater cannot push via GIT_DIR= redirecting outside dev repo", () => {
  const env = {
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: "plugin-updater",
    PARADIUS_DEV_REPO: "/home/x/.paradius/dev-repo",
  };
  const d = decideShellMutatorPolicy(
    { command: "GIT_DIR=/tmp/t/.git git push", cwd: "/home/x/.paradius/dev-repo" },
    env,
  );
  assert.equal(d.permission, "deny");
});
