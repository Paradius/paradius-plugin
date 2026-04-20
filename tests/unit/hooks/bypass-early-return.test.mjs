import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { bypassFilePath } from "../../../dist/lib/bypass-state.mjs";

const HOOK_MCP = new URL("../../../dist/hooks/before-mcp-dispatch.mjs", import.meta.url).pathname;
const HOOK_MUT = new URL("../../../dist/hooks/before-shell-mutator-deny.mjs", import.meta.url)
  .pathname;
const HOOK_TASK = new URL("../../../dist/hooks/before-tool-task-deny.mjs", import.meta.url)
  .pathname;
const HOOK_AGENT = new URL("../../../dist/hooks/before-shell-agent-deny.mjs", import.meta.url)
  .pathname;

/**
 * @param {string} hookPath
 * @param {unknown} input
 * @param {Record<string, string | undefined>} extraEnv
 */
function runHook(hookPath, input, extraEnv) {
  return new Promise((resolve) => {
    const p = spawn("node", [hookPath], { env: { ...process.env, ...extraEnv } });
    let out = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.on("exit", (code) => resolve({ code, out }));
    p.stdin.end(JSON.stringify(input));
  });
}

/**
 * @param {string} cwd
 * @param {string} sessionId
 * @param {number} expiresAt
 */
async function writeBypassPayload(cwd, sessionId, expiresAt) {
  const now = Date.now();
  const body = {
    session_id: sessionId,
    activated_at: now,
    expires_at: expiresAt,
    reason: "test",
  };
  await mkdir(join(cwd, ".cursor-session", "bypass"), { recursive: true });
  await writeFile(bypassFilePath(cwd, sessionId), `${JSON.stringify(body)}\n`);
}

describe("hooks bypass early return", () => {
  /** @type {string} */
  let cwd;
  const sid = "hook-bypass-sid";

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "ber-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("before-mcp-dispatch with active bypass emits allow (skips budget)", async () => {
    const bud = {
      session_id: sid,
      started_at: new Date().toISOString(),
      dispatches_count: 99,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 1, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
    };
    await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
    await writeFile(join(cwd, ".cursor-session/budget", `${sid}.json`), JSON.stringify(bud));
    await writeBypassPayload(cwd, sid, Date.now() + 600_000);
    const input = { tool_name: "paradius_dispatch", tool_input: { role: "explore", task: "x" } };
    const { code, out } = await runHook(HOOK_MCP, input, {
      PARADIUS_CWD: cwd,
      PARADIUS_SESSION_ID: sid,
    });
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });

  it("before-shell-mutator-deny with active bypass emits allow for mutator", async () => {
    await writeBypassPayload(cwd, sid, Date.now() + 600_000);
    const { code, out } = await runHook(
      HOOK_MUT,
      { command: "git commit -m x", cwd },
      {
        PARADIUS_CWD: cwd,
        PARADIUS_SESSION_ID: sid,
        PARADIUS_SUBAGENT_SESSION: "1",
        PARADIUS_SUBAGENT_ROLE: "implementer",
      },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });

  it("before-tool-task-deny with active bypass emits allow", async () => {
    await writeBypassPayload(cwd, sid, Date.now() + 600_000);
    const { code, out } = await runHook(
      HOOK_TASK,
      { tool_name: "Task", tool_input: { prompt: "x" } },
      { PARADIUS_CWD: cwd, PARADIUS_SESSION_ID: sid },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });

  it("before-shell-agent-deny with active bypass emits allow for cursor-agent", async () => {
    await writeBypassPayload(cwd, sid, Date.now() + 600_000);
    const { code, out } = await runHook(
      HOOK_AGENT,
      { command: "cursor-agent -p 'x'" },
      { PARADIUS_CWD: cwd, PARADIUS_SESSION_ID: sid },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });

  it("expired bypass: before-tool-task-deny denies and removes stale file", async () => {
    await writeBypassPayload(cwd, sid, 1);
    const p = bypassFilePath(cwd, sid);
    const { code, out } = await runHook(
      HOOK_TASK,
      { tool_name: "Task", tool_input: { prompt: "x" } },
      { PARADIUS_CWD: cwd, PARADIUS_SESSION_ID: sid },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
    const { existsSync } = await import("node:fs");
    assert.ok(!existsSync(p));
  });
});
