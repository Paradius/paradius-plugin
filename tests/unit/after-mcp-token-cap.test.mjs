import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const HOOK = new URL("../../dist/hooks/after-mcp-dispatch.mjs", import.meta.url).pathname;

function run(input, env) {
  return new Promise((resolve) => {
    const p = spawn("node", [HOOK], { env: { ...process.env, ...env } });
    let out = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.on("exit", (code) => resolve({ code, out }));
    p.stdin.end(JSON.stringify(input));
  });
}

function baseToolOutput(overrides = {}) {
  return JSON.stringify({
    ok: true,
    result: "ok",
    session_id: "abc",
    duration_ms: 100,
    usage: { input: 10, output: 10, cacheRead: 0 },
    tool_calls: 0,
    breadcrumb_path: "/tmp/b.md",
    ...overrides,
  });
}

describe("after-mcp-dispatch token cap", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "tokcap-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("allows ~500 est tokens for executor without change", async () => {
    const toolOutput = baseToolOutput({ result: "x".repeat(2000) });
    const { code, out } = await run(
      {
        tool_name: "paradius_dispatch",
        tool_input: { role: "code-reviewer", task: "t" },
        tool_output: toolOutput,
      },
      { PARADIUS_CWD: cwd },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.tool_output, toolOutput);
    assert.match(parsed.additional_context, /\[PARADIUS_STATUS\]/);
  });

  it("warns and truncates for coordinator when est tokens between budget and 1.5x", async () => {
    const toolOutput = baseToolOutput({ result: "x".repeat(10_000) });
    const { code, out } = await run(
      {
        tool_name: "paradius_dispatch",
        tool_input: { role: "planner", task: "t" },
        tool_output: toolOutput,
      },
      { PARADIUS_CWD: cwd },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    const next = JSON.parse(parsed.tool_output);
    assert.match(next.result, /\[TRUNCATED_BY_PARADIUS:/);
  });

  it("fails closed when est tokens exceed 1.5x budget for coordinator", async () => {
    const toolOutput = baseToolOutput({ result: "x".repeat(14_000) });
    const { code, out } = await run(
      {
        tool_name: "paradius_dispatch",
        tool_input: { role: "planner", task: "t" },
        tool_output: toolOutput,
      },
      { PARADIUS_CWD: cwd },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
    assert.match(parsed.user_message, /token budget/);
  });
});
