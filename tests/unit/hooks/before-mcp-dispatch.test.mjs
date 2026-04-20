import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/before-mcp-dispatch.mjs", import.meta.url).pathname;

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

describe("before-mcp-dispatch", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "bmd-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("denies unknown role", async () => {
    const { out } = await run(envelope("no-such", "x"), { PARADIUS_CWD: cwd });
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
  });

  it("allows read-intent role (explore)", async () => {
    const { out } = await run(envelope("explore", "summarize the repo"), { PARADIUS_CWD: cwd });
    const parsed = out.trim() ? JSON.parse(out.trim()) : {};
    assert.notEqual(parsed.permission, "deny");
    assert.notEqual(parsed.permission, "ask");
  });

  it("asks on modify intent (default mode)", async () => {
    const { out } = await run(envelope("implementer", "create a new login module"), {
      PARADIUS_CWD: cwd,
    });
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "ask");
  });

  it("state-mode: denies without fresh confirmation", async () => {
    const { out } = await run(envelope("implementer", "refactor the api"), {
      PARADIUS_CWD: cwd,
      PARADIUS_GATE_MODE: "state",
    });
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
  });

  it("state-mode: allows with fresh confirmation", async () => {
    await writeFile(
      join(cwd, ".cursor-session/askq-state.json"),
      JSON.stringify({ last_confirmed_at: Date.now() }),
    );
    const { out } = await run(envelope("implementer", "refactor the api"), {
      PARADIUS_CWD: cwd,
      PARADIUS_GATE_MODE: "state",
    });
    const parsed = out.trim() ? JSON.parse(out.trim()) : {};
    assert.notEqual(parsed.permission, "deny");
    assert.notEqual(parsed.permission, "ask");
  });

  it("denies when budget exceeded", async () => {
    const bud = {
      session_id: "t",
      started_at: new Date().toISOString(),
      dispatches_count: 5,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 1, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
    };
    await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
    await writeFile(join(cwd, ".cursor-session/budget/unknown.json"), JSON.stringify(bud));
    const { out } = await run(envelope("explore", "anything"), { PARADIUS_CWD: cwd });
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
    assert.match(parsed.user_message, /budget/i);
  });
});
