import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { handleParadiusSessionComplete } from "../../dist/mcp-server/tools/paradius-session-complete.mjs";

function noopPrecompletionCommand() {
  return process.platform === "win32" ? "cmd /c exit 0" : "sh -c 'exit 0'";
}

function failingPrecompletionCommand() {
  return process.platform === "win32" ? "cmd /c exit 1" : "sh -c 'exit 1'";
}

async function mkCwd({ dispatches = [], breadcrumbs = {}, preCommand } = {}) {
  const cwd = join(tmpdir(), `paradius-sc-${Date.now()}-${Math.random()}`);
  const sid = "sess-test01";
  await mkdir(join(cwd, ".cursor-session", sid, "breadcrumbs"), { recursive: true });
  await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
  await writeFile(
    join(cwd, ".paradius-precompletion.json"),
    JSON.stringify({
      command: preCommand ?? noopPrecompletionCommand(),
      timeout_ms: 5000,
      required: true,
    }),
  );
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches,
    active_plan: null,
  });
  for (const [name, body] of Object.entries(breadcrumbs)) {
    await writeFile(join(cwd, ".cursor-session", sid, "breadcrumbs", name), body);
  }
  return { cwd, sid };
}

test("session_complete gates-passed refuses without reviewer+verifier breadcrumbs", async () => {
  const { cwd, sid } = await mkCwd({
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
    ],
  });
  const result = await handleParadiusSessionComplete(
    { session_id: sid, outcome: "gates-passed" },
    cwd,
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "NO_GATE_EVIDENCE");
  await rm(cwd, { recursive: true });
});

test("session_complete gates-passed succeeds with evidence", async () => {
  const { cwd, sid } = await mkCwd({
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
      {
        id: "d2",
        role: "code-reviewer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
      {
        id: "d3",
        role: "verifier",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
    ],
    breadcrumbs: {
      "001_code-reviewer.md": "---\nrole: code-reviewer\n---\n",
      "002_verifier.md": "---\nrole: verifier\n---\n",
    },
  });
  const result = await handleParadiusSessionComplete(
    { session_id: sid, outcome: "gates-passed" },
    cwd,
  );
  assert.equal(result.ok, true);
  const body = await readFile(result.marker_path, "utf8");
  const parsed = JSON.parse(body);
  assert.equal(parsed.outcome, "gates-passed");
  assert.equal(parsed.gate_evidence.reviewer_breadcrumbs.length, 1);
  await rm(cwd, { recursive: true });
});

test("session_complete gates-passed with evidence fails when pre-completion command exits non-zero", async () => {
  const { cwd, sid } = await mkCwd({
    preCommand: failingPrecompletionCommand(),
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
      {
        id: "d2",
        role: "code-reviewer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
      {
        id: "d3",
        role: "verifier",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "ok",
      },
    ],
    breadcrumbs: {
      "001_code-reviewer.md": "---\nrole: code-reviewer\n---\n",
      "002_verifier.md": "---\nrole: verifier\n---\n",
    },
  });
  const result = await handleParadiusSessionComplete(
    { session_id: sid, outcome: "gates-passed" },
    cwd,
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "PRE_COMPLETION_FAILED");
  await rm(cwd, { recursive: true });
});

test("session_complete force-closed writes marker regardless of evidence", async () => {
  const { cwd, sid } = await mkCwd({
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "running",
      },
    ],
  });
  const result = await handleParadiusSessionComplete(
    {
      session_id: sid,
      outcome: "force-closed",
      note: "aborted",
      reason: "force-closed integration test reason with enough chars",
    },
    cwd,
  );
  assert.equal(result.ok, true);
  await rm(cwd, { recursive: true });
});

test("session_complete rejects path-traversal session_id", async () => {
  const result = await handleParadiusSessionComplete(
    { session_id: "../../bad", outcome: "user-closed" },
    tmpdir(),
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "INVALID_SESSION_ID");
});

test("session_complete refuses gates-passed if any dispatch is still running", async () => {
  const { cwd, sid } = await mkCwd({
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        tier: "executor",
        tokens_in: 0,
        tokens_out: 0,
        started_at: new Date().toISOString(),
        ended_at: new Date().toISOString(),
        status: "running",
      },
    ],
    breadcrumbs: {
      "001_code-reviewer.md": "---\nrole: code-reviewer\n---\n",
      "002_verifier.md": "---\nrole: verifier\n---\n",
    },
  });
  const result = await handleParadiusSessionComplete(
    { session_id: sid, outcome: "gates-passed" },
    cwd,
  );
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "RUNNING_DISPATCHES");
  await rm(cwd, { recursive: true });
});
