import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { classify } from "../../dist/lib/command-classifier.mjs";
import { decideShellMutatorPolicy } from "../../dist/lib/shell-mutator-policy.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const hooksJsonPath = resolve(pluginRoot, "hooks/hooks-cursor.json");

/**
 * These tests document the non-overlap of before-shell-mutator-deny and
 * before-shell-agent-deny. Each hook catches a disjoint set of commands.
 * If this ever regresses (e.g. mutator starts classifying cursor-agent),
 * one of these assertions will fail and we'll know to revisit the composition.
 */
describe("shell hooks composition — agent-deny vs mutator-deny", () => {
  const MAIN_ENV = {};
  const SUBAGENT_ENV = {
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: "flutter-code-reviewer",
  };

  it("cursor-agent invocations are invisible to mutator-deny (owned by agent-deny)", () => {
    for (const cmd of [
      "cursor-agent -p 'hi'",
      "agent dispatch foo",
      "/usr/local/bin/cursor-agent",
    ]) {
      assert.equal(classify(cmd), "unknown", `mutator should not classify "${cmd}"`);
      const dec = decideShellMutatorPolicy({ command: cmd }, MAIN_ENV);
      assert.equal(
        dec.permission,
        "allow",
        `mutator-deny must allow "${cmd}" (agent-deny owns it)`,
      );
    }
  });

  it("git mutators are invisible to agent-deny's matcher (owned by mutator-deny)", async () => {
    const hooks = JSON.parse(await readFile(hooksJsonPath, "utf8"));
    const entry = hooks.hooks.beforeShellExecution.find((h) =>
      String(h.command).includes("before-shell-agent-deny"),
    );
    assert.ok(entry?.matcher, "hooks-cursor.json must define agent-deny matcher");
    const agentMatcher = new RegExp(entry.matcher);
    const gitCmds = ["git commit -m x", "git push origin main", "git reset --hard HEAD"];
    for (const cmd of gitCmds) {
      assert.ok(!agentMatcher.test(cmd), `agent-deny must not match "${cmd}"`);
    }
    assert.equal(
      decideShellMutatorPolicy({ command: "git commit -m x" }, SUBAGENT_ENV).permission,
      "deny",
    );
  });

  it("paradius-install is universally denied by mutator-deny (agent-deny wouldn't match)", () => {
    const cmd = "pnpm paradius-install";
    assert.equal(classify(cmd), "install-forbidden");
    assert.equal(decideShellMutatorPolicy({ command: cmd }, MAIN_ENV).permission, "deny");
    assert.equal(decideShellMutatorPolicy({ command: cmd }, SUBAGENT_ENV).permission, "deny");
  });

  it("safe commands pass both hooks", () => {
    for (const cmd of ["ls -la", "git status", "git log --oneline"]) {
      assert.equal(decideShellMutatorPolicy({ command: cmd }, MAIN_ENV).permission, "allow");
      assert.equal(decideShellMutatorPolicy({ command: cmd }, SUBAGENT_ENV).permission, "allow");
    }
  });
});
