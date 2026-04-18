import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/before-shell-agent-deny.mjs", import.meta.url).pathname;

function run(input) {
  return new Promise((resolve) => {
    const p = spawn("node", [HOOK]);
    let out = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.on("exit", (code) => resolve({ code, out }));
    p.stdin.end(JSON.stringify(input));
  });
}

describe("before-shell-agent-deny", () => {
  const deny = [
    "agent -p 'hi'",
    "agent --print --model sonnet-x",
    "agent acp",
    "agent --chat",
    "/usr/local/bin/agent --print",
    "~/.local/bin/agent -p 'x'",
    "cursor-agent -p 'x'",
    "ls; agent -p 'x'",
    "foo && agent --chat",
    "false || agent -p 'x'",
    "echo hi | agent -p 'x'",
  ];
  const allow = [
    "agent status",
    "agent --version",
    "agent --help",
    "agent login",
    "agent logout",
    "agent --list-models",
    "echo hello",
    "git status",
    "node dist/paradius.mjs",
    'echo "the agent is busy"',
    "echo 'please notify the agent after build'",
    "cat agentlog.txt",
    "grep agent README.md",
  ];

  for (const cmd of deny) {
    it(`denies: ${cmd}`, async () => {
      const { out } = await run({ command: cmd });
      const parsed = JSON.parse(out.trim());
      assert.equal(parsed.permission, "deny", cmd);
    });
  }
  for (const cmd of allow) {
    it(`allows: ${cmd}`, async () => {
      const { out } = await run({ command: cmd });
      const parsed = out.trim() ? JSON.parse(out.trim()) : {};
      assert.notEqual(parsed.permission, "deny", cmd);
    });
  }
});
