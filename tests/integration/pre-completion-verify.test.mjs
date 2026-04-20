import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { handleParadiusSessionComplete } from "../../dist/mcp-server/tools/paradius-session-complete.mjs";

function exitCommand(code) {
  return process.platform === "win32" ? `cmd /c exit ${code}` : `sh -c 'exit ${code}'`;
}

async function mkWorkspace({ testCmdExit, hasEvidence = true }) {
  const cwd = join(tmpdir(), `pdx-pcv-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  await mkdir(join(cwd, ".cursor-session/sess-x/breadcrumbs"), { recursive: true });
  await writeBudget(cwd, "sess-x", { session_id: "sess-x", dispatches: [], active_plan: null });
  if (hasEvidence) {
    await writeFile(
      join(cwd, ".cursor-session/sess-x/breadcrumbs/001_code-reviewer.md"),
      "---\nrole: code-reviewer\n---",
    );
    await writeFile(
      join(cwd, ".cursor-session/sess-x/breadcrumbs/002_verifier.md"),
      "---\nrole: verifier\n---",
    );
  }
  const cmd = exitCommand(testCmdExit);
  await writeFile(
    join(cwd, ".paradius-precompletion.json"),
    JSON.stringify({
      command: cmd,
      timeout_ms: 5000,
      required: true,
    }),
  );
  return cwd;
}

test("session_complete gates-passed refuses when pre-completion test exits non-zero", async () => {
  const cwd = await mkWorkspace({ testCmdExit: 1 });
  try {
    const r = await handleParadiusSessionComplete(
      { session_id: "sess-x", outcome: "gates-passed" },
      cwd,
    );
    assert.equal(r.ok, false);
    assert.equal(r.error.code, "PRE_COMPLETION_FAILED");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("session_complete gates-passed succeeds when pre-completion test exits 0", async () => {
  const cwd = await mkWorkspace({ testCmdExit: 0 });
  try {
    const r = await handleParadiusSessionComplete(
      { session_id: "sess-x", outcome: "gates-passed" },
      cwd,
    );
    assert.equal(r.ok, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("session_complete gates-passed still refuses without reviewer breadcrumb (plan C gate)", async () => {
  const cwd = await mkWorkspace({ testCmdExit: 0, hasEvidence: false });
  try {
    const r = await handleParadiusSessionComplete(
      { session_id: "sess-x", outcome: "gates-passed" },
      cwd,
    );
    assert.equal(r.ok, false);
    assert.equal(r.error.code, "NO_GATE_EVIDENCE");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("force-closed skips pre-completion verify", async () => {
  const cwd = await mkWorkspace({ testCmdExit: 1 });
  try {
    const r = await handleParadiusSessionComplete(
      {
        session_id: "sess-x",
        outcome: "force-closed",
        reason: "force-closed skips pre-completion verify test reason",
      },
      cwd,
    );
    assert.equal(r.ok, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("precompletion config with required:false degrades failure to warn (still ok)", async () => {
  const cwd = await mkWorkspace({ testCmdExit: 1 });
  try {
    await writeFile(
      join(cwd, ".paradius-precompletion.json"),
      JSON.stringify({
        command: exitCommand(1),
        timeout_ms: 5000,
        required: false,
      }),
    );
    const r = await handleParadiusSessionComplete(
      { session_id: "sess-x", outcome: "gates-passed" },
      cwd,
    );
    assert.equal(r.ok, true, "required:false should allow completion with warning");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
