import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/before-tool-task-deny.mjs", import.meta.url).pathname;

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

describe("before-tool-task-deny", () => {
  it("denies Task tool with agent_message", async () => {
    const { code, out } = await run({ tool_name: "Task", tool_input: { prompt: "x" } });
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
    assert.match(parsed.agent_message, /mcp_paradius_dispatch/);
  });
});
