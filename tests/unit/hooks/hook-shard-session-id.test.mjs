import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeActiveSession } from "../../../dist/lib/active-session-registry.mjs";
import { installIsolatedParadiusRegistry } from "../../helpers/isolated-paradius-home.mjs";

const HOOK_MCP = new URL("../../../dist/hooks/before-mcp-dispatch.mjs", import.meta.url).pathname;
const HOOK_MUT = new URL("../../../dist/hooks/before-shell-mutator-deny.mjs", import.meta.url)
  .pathname;
const HOOK_TASK = new URL("../../../dist/hooks/before-tool-task-deny.mjs", import.meta.url)
  .pathname;
const HOOK_AGENT = new URL("../../../dist/hooks/before-shell-agent-deny.mjs", import.meta.url)
  .pathname;

const SHARD_SESSION = "hook-shard-sess-1";

/**
 * @param {string} hookPath
 * @param {unknown} input
 * @param {string} workspaceCwd
 */
function runHook(hookPath, input, workspaceCwd) {
  return new Promise((resolve) => {
    const env = { ...process.env, PARADIUS_CWD: workspaceCwd };
    Reflect.deleteProperty(env, "PARADIUS_SESSION_ID");
    Reflect.deleteProperty(env, "PARADIUS_LOG_SCOPE");
    const p = spawn("node", [hookPath], { env });
    let out = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.on("exit", (code) => resolve({ code, out }));
    p.stdin.end(JSON.stringify(input));
  });
}

/**
 * @param {string} workspaceCwd
 * @param {string} expectSessionId
 */
async function assertLogSessionId(workspaceCwd, expectSessionId) {
  const logPath = join(workspaceCwd, ".cursor-session", "logs", "paradius.ndjson");
  const raw = await readFile(logPath, "utf8");
  const lines = raw
    .trim()
    .split("\n")
    .filter((l) => l.length > 0);
  assert.ok(lines.length > 0, "expected at least one NDJSON line");
  const withSid = lines.map((l) => JSON.parse(l)).find((e) => typeof e.session_id === "string");
  assert.ok(withSid, "expected a log line with session_id");
  assert.equal(withSid.session_id, expectSessionId);
  assert.notEqual(withSid.session_id, "unknown");
}

describe("hook session_id from sharded active-session when env id is missing", () => {
  /** @type {Awaited<ReturnType<typeof installIsolatedParadiusRegistry>>} */
  let registry;
  /** @type {string} */
  let cwd;

  beforeEach(async () => {
    registry = await installIsolatedParadiusRegistry();
    cwd = await mkdtemp(join(tmpdir(), "hssi-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
    await writeActiveSession(
      {
        session_id: SHARD_SESSION,
        workspace_cwd: cwd,
        activated_at: Date.now(),
        pid: process.pid,
      },
      cwd,
    );
  });

  afterEach(async () => {
    await registry.restore();
    if (cwd) {
      await rm(cwd, { recursive: true, force: true });
    }
  });

  it("before-mcp-dispatch logs shard session_id", async () => {
    const { code } = await runHook(
      HOOK_MCP,
      { tool_name: "paradius_dispatch", tool_input: { role: "explore", task: "t" } },
      cwd,
    );
    assert.equal(code, 0);
    await assertLogSessionId(cwd, SHARD_SESSION);
  });

  it("before-shell-mutator-deny logs shard session_id", async () => {
    const { code } = await runHook(HOOK_MUT, { command: "echo x" }, cwd);
    assert.equal(code, 0);
    await assertLogSessionId(cwd, SHARD_SESSION);
  });

  it("before-tool-task-deny logs shard session_id", async () => {
    const { code } = await runHook(HOOK_TASK, { tool_name: "task", tool_input: {} }, cwd);
    assert.equal(code, 0);
    await assertLogSessionId(cwd, SHARD_SESSION);
  });

  it("before-shell-agent-deny logs shard session_id on deny path", async () => {
    const { code } = await runHook(HOOK_AGENT, { command: "cursor-agent do-work" }, cwd);
    assert.equal(code, 0);
    await assertLogSessionId(cwd, SHARD_SESSION);
  });
});
