import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/after-mcp-dispatch.mjs", import.meta.url).pathname;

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

describe("after-mcp-dispatch", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "amd-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("emits status context with budget + dispatch info", async () => {
    const bud = {
      session_id: "t",
      started_at: new Date().toISOString(),
      dispatches_count: 3,
      tokens_accumulated: { input: 27_000, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: { "code-reviewer": 1 },
    };
    await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
    await writeFile(join(cwd, ".cursor-session/budget/unknown.json"), JSON.stringify(bud));
    const toolOutput = JSON.stringify({
      ok: true,
      result: "ok",
      session_id: "abc",
      duration_ms: 12_345,
      usage: { input: 8900, output: 340, cacheRead: 0 },
      tool_calls: 2,
      breadcrumb_path: `${cwd}/.cursor-session/breadcrumbs/003.md`,
    });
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
    assert.ok(typeof parsed.tool_output === "string");
    assert.match(parsed.additional_context, /\[PARADIUS_STATUS\]/);
    assert.match(parsed.additional_context, /dispatched=code-reviewer/);
    assert.match(parsed.additional_context, /3\/10/);
  });

  it("is silent if tool_output missing", async () => {
    const { out } = await run({ tool_name: "paradius_dispatch" }, { PARADIUS_CWD: cwd });
    const parsed = out.trim() ? JSON.parse(out.trim()) : {};
    assert.equal(parsed.additional_context, undefined);
  });
});
