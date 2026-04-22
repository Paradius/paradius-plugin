import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decideShellMutatorPolicy } from "../../dist/lib/shell-mutator-policy.mjs";

describe("shell mutator policy", () => {
  it("main: safe and unknown allow; push asks; commit asks", () => {
    const env = { ...process.env };
    env.PARADIUS_SUBAGENT_SESSION = undefined;
    env.PARADIUS_SUBAGENT_ROLE = undefined;
    assert.equal(
      decideShellMutatorPolicy({ command: "git status", cwd: "/tmp" }, env).permission,
      "allow",
    );
    assert.equal(
      decideShellMutatorPolicy({ command: "ls -la", cwd: "/tmp" }, env).permission,
      "allow",
    );
    assert.equal(
      decideShellMutatorPolicy({ command: "git commit -m x", cwd: "/tmp" }, env).permission,
      "ask",
    );
    assert.equal(
      decideShellMutatorPolicy({ command: "git push origin main", cwd: "/tmp" }, env).permission,
      "ask",
    );
  });

  it("main: paradius-install denied", () => {
    const env = { ...process.env };
    env.PARADIUS_SUBAGENT_SESSION = undefined;
    assert.equal(
      decideShellMutatorPolicy({ command: "pnpm paradius-install", cwd: "/tmp" }, env).permission,
      "deny",
    );
  });

  it("subagent implementer: git commit denied", () => {
    const env = {
      ...process.env,
      PARADIUS_SUBAGENT_SESSION: "1",
      PARADIUS_SUBAGENT_ROLE: "implementer",
    };
    assert.equal(
      decideShellMutatorPolicy({ command: "git commit -m x", cwd: "/tmp" }, env).permission,
      "deny",
    );
  });

  it("plugin-updater in dev repo: commit denied, force push denied", () => {
    const dev = "/home/dev/paradius-plugin";
    const env = {
      ...process.env,
      PARADIUS_SUBAGENT_SESSION: "1",
      PARADIUS_SUBAGENT_ROLE: "plugin-updater",
      PARADIUS_DEV_REPO: dev,
    };
    assert.equal(
      decideShellMutatorPolicy({ command: "git commit -m x", cwd: `${dev}/src` }, env).permission,
      "deny",
    );
    assert.equal(
      decideShellMutatorPolicy({ command: "git push --force origin main", cwd: `${dev}/src` }, env)
        .permission,
      "deny",
    );
  });

  it("plugin-updater outside dev repo: deny", () => {
    const dev = "/home/dev/paradius-plugin";
    const env = {
      ...process.env,
      PARADIUS_SUBAGENT_SESSION: "1",
      PARADIUS_SUBAGENT_ROLE: "plugin-updater",
      PARADIUS_DEV_REPO: dev,
    };
    assert.equal(
      decideShellMutatorPolicy({ command: "git commit -m x", cwd: "/tmp/other" }, env).permission,
      "deny",
    );
  });

  it("plugin-updater: paradius-install denied", () => {
    const dev = "/home/dev/paradius-plugin";
    const env = {
      ...process.env,
      PARADIUS_SUBAGENT_SESSION: "1",
      PARADIUS_SUBAGENT_ROLE: "plugin-updater",
      PARADIUS_DEV_REPO: dev,
    };
    assert.equal(
      decideShellMutatorPolicy({ command: "pnpm paradius-install", cwd: dev }, env).permission,
      "deny",
    );
  });
});
