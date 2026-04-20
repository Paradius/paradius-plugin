import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const HOOK = new URL("../../dist/hooks/before-mcp-dispatch.mjs", import.meta.url).pathname;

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

function envelope(role, task) {
  return { tool_name: "paradius_dispatch", tool_input: { role, task } };
}

describe("before-mcp NO-Opus nested", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "opus-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
    await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
    await writeFile(
      join(cwd, ".cursor-session/budget/unknown.json"),
      JSON.stringify({
        session_id: "s",
        started_at: new Date().toISOString(),
        dispatches_count: 0,
        tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
        caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
        per_role_counts: {},
        dispatches: [],
      }),
    );
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("allows nested dispatch when model is not opus (explore + read intent)", async () => {
    const { code, out } = await run(envelope("explore", "summarize the repo"), {
      PARADIUS_CWD: cwd,
      PARADIUS_PARENT_DISPATCH_ID: "parent-1",
    });
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.notEqual(parsed.permission, "deny");
  });

  it("allows top-level dispatch without parent env (nested opus rule not applied)", async () => {
    const { code, out } = await run(envelope("explore", "summarize the repo"), {
      PARADIUS_CWD: cwd,
    });
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.notEqual(parsed.permission, "deny");
  });
});
