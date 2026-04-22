import assert from "node:assert/strict";
import { test } from "node:test";
import { decideShellMutatorPolicy } from "../../dist/lib/shell-mutator-policy.mjs";

const mainEnv = () => ({
  ...process.env,
  PARADIUS_SUBAGENT_SESSION: undefined,
  PARADIUS_SUBAGENT_ROLE: undefined,
});

const subagentEnv = (role) => ({
  ...process.env,
  PARADIUS_SUBAGENT_SESSION: "1",
  PARADIUS_SUBAGENT_ROLE: role,
});

test("main: git commit asks for confirmation", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: 'git commit -m "x"' }, mainEnv()).permission,
    "ask",
  );
});

test("main: git add asks for confirmation", () => {
  assert.equal(decideShellMutatorPolicy({ command: "git add ." }, mainEnv()).permission, "ask");
});

test("main: git tag asks for confirmation", () => {
  assert.equal(decideShellMutatorPolicy({ command: "git tag v1" }, mainEnv()).permission, "ask");
});

test("main: git stash push asks for confirmation", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: "git stash push" }, mainEnv()).permission,
    "ask",
  );
});

test("main: git push asks for confirmation", () => {
  assert.equal(decideShellMutatorPolicy({ command: "git push" }, mainEnv()).permission, "ask");
});

test("main: git status allows", () => {
  assert.equal(decideShellMutatorPolicy({ command: "git status" }, mainEnv()).permission, "allow");
});

test("main: git log allows", () => {
  assert.equal(decideShellMutatorPolicy({ command: "git log" }, mainEnv()).permission, "allow");
});

test("subagent plugin-architect: git commit denied", () => {
  const d = decideShellMutatorPolicy(
    { command: 'git commit -m "x"' },
    subagentEnv("plugin-architect"),
  );
  assert.equal(d.permission, "deny");
  assert.match(d.user_message, /plugin-architect/);
});

test("subagent plugin-architect: git push denied", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: "git push" }, subagentEnv("plugin-architect")).permission,
    "deny",
  );
});

test("subagent plugin-updater: git commit denied", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: "git commit" }, subagentEnv("plugin-updater")).permission,
    "deny",
  );
});

test("subagent explore: git status allows", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: "git status" }, subagentEnv("explore")).permission,
    "allow",
  );
});

test("subagent plugin-architect: git add denied", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: "git add ." }, subagentEnv("plugin-architect")).permission,
    "deny",
  );
});

test("subagent plugin-architect git push --force denied", () => {
  assert.equal(
    decideShellMutatorPolicy({ command: "git push --force" }, subagentEnv("plugin-architect"))
      .permission,
    "deny",
  );
});
