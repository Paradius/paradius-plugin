import assert from "node:assert/strict";
import { test } from "node:test";
import { decideShellMutatorPolicy } from "../../dist/lib/shell-mutator-policy.mjs";

const customerEnv = (overrides = {}) => ({
  PARADIUS_SUBAGENT_SESSION: "1",
  PARADIUS_SUBAGENT_ROLE: "kotlin-spring-release-manager",
  PARADIUS_DEV_REPO: "/home/x/.paradius/dev-repo",
  ...overrides,
});

test("customer-release subagent is ALLOWED 'git tag v1.2.3' in customer cwd", () => {
  const d = decideShellMutatorPolicy(
    { command: "git tag v1.2.3", cwd: "/workspace/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "allow");
});

test("customer-release is ALLOWED 'git push --follow-tags' in customer cwd", () => {
  const d = decideShellMutatorPolicy(
    { command: "git push --follow-tags origin main", cwd: "/workspace/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "allow");
});

test("customer-release is ALLOWED 'git commit -am' in customer cwd", () => {
  const d = decideShellMutatorPolicy(
    { command: "git commit -am 'release v1.2.3'", cwd: "/workspace/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "allow");
});

test("customer-release is DENIED 'git push --force' (catastrophic)", () => {
  const d = decideShellMutatorPolicy(
    { command: "git push --force origin main", cwd: "/workspace/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "deny");
  assert.match(d.user_message, /catastrophic|force/i);
});

test("customer-release is DENIED 'git reset --hard HEAD~3'", () => {
  const d = decideShellMutatorPolicy(
    { command: "git reset --hard HEAD~3", cwd: "/workspace/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "deny");
});

test("customer-release is DENIED 'git branch -D main' (catastrophic)", () => {
  const d = decideShellMutatorPolicy(
    { command: "git branch -D main", cwd: "/workspace/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "deny");
});

test("customer-release is DENIED when cwd IS inside $PARADIUS_DEV_REPO", () => {
  const d = decideShellMutatorPolicy(
    { command: "git tag v1.2.3", cwd: "/home/x/.paradius/dev-repo/customer" },
    customerEnv(),
  );
  assert.equal(d.permission, "deny");
  assert.match(d.user_message, /customer repo|dev repo|\$PARADIUS_DEV_REPO/i);
});

test("regular (non-release) subagent is STILL DENIED mutator-remote in customer cwd", () => {
  const d = decideShellMutatorPolicy(
    { command: "git push origin main", cwd: "/workspace/customer" },
    customerEnv({ PARADIUS_SUBAGENT_ROLE: "implementer" }),
  );
  assert.equal(d.permission, "deny");
});
