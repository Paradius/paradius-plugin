import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { handleParadiusSessionComplete } from "../../dist/mcp-server/tools/paradius-session-complete.mjs";

describe("paradius_session_complete escape hatches", () => {
  let root;
  let prevEscape;
  let prevConfirm;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-session-escape-"));
    prevEscape = process.env.PARADIUS_ALLOW_ESCAPE_HATCHES;
    prevConfirm = process.env.PARADIUS_CONFIRM_USER_CLOSE;
    Reflect.deleteProperty(process.env, "PARADIUS_ALLOW_ESCAPE_HATCHES");
    Reflect.deleteProperty(process.env, "PARADIUS_CONFIRM_USER_CLOSE");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
    if (prevEscape === undefined)
      Reflect.deleteProperty(process.env, "PARADIUS_ALLOW_ESCAPE_HATCHES");
    else process.env.PARADIUS_ALLOW_ESCAPE_HATCHES = prevEscape;
    if (prevConfirm === undefined)
      Reflect.deleteProperty(process.env, "PARADIUS_CONFIRM_USER_CLOSE");
    else process.env.PARADIUS_CONFIRM_USER_CLOSE = prevConfirm;
  });

  it("force-closed without reason → REASON_REQUIRED, no marker", async () => {
    const r = await handleParadiusSessionComplete(
      { session_id: "esc-1", outcome: "force-closed" },
      root,
    );
    assert.equal(r.ok, false);
    assert.equal(r.error.code, "REASON_REQUIRED");
    await assert.rejects(
      async () => readFile(join(root, ".cursor-session", "esc-1", ".session.done"), "utf8"),
      (e) => e.code === "ENOENT",
    );
  });

  it("force-closed with 10-char reason → REASON_REQUIRED", async () => {
    const r = await handleParadiusSessionComplete(
      { session_id: "esc-2", outcome: "force-closed", reason: "1234567890" },
      root,
    );
    assert.equal(r.ok, false);
    assert.equal(r.error.code, "REASON_REQUIRED");
  });

  it("force-closed with valid reason → marker + NDJSON session.force_close", async () => {
    const reason = "this is twenty chars minimum force close reason here";
    const r = await handleParadiusSessionComplete(
      { session_id: "esc-3", outcome: "force-closed", reason },
      root,
    );
    assert.equal(r.ok, true);
    const nd = join(root, ".cursor-session", "logs-test", "paradius.ndjson");
    const logText = await readFile(nd, "utf8");
    const lines = logText
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const hit = lines.find((j) => j.event === "session.force_close");
    assert.ok(hit);
    assert.equal(hit.reason, reason);
  });

  it("user-closed first call → NEEDS_USER_CONFIRM + challenge file", async () => {
    const r = await handleParadiusSessionComplete(
      { session_id: "esc-4", outcome: "user-closed" },
      root,
    );
    assert.equal(r.ok, false);
    assert.equal(r.error.code, "NEEDS_USER_CONFIRM");
    assert.ok(r.error.challenge_id);
    const dir = join(root, ".cursor-session", "close-challenges");
    const files = await readdir(dir);
    assert.ok(files.includes(`${r.error.challenge_id}.json`));
  });

  it("user-closed second call without env → NEEDS_USER_CONFIRM", async () => {
    const first = await handleParadiusSessionComplete(
      { session_id: "esc-5", outcome: "user-closed" },
      root,
    );
    assert.equal(first.ok, false);
    assert.ok("challenge_id" in first.error);
    const id = first.error.challenge_id;
    assert.ok(typeof id === "string");
    const second = await handleParadiusSessionComplete(
      { session_id: "esc-5", outcome: "user-closed", confirm_challenge_id: id },
      root,
    );
    assert.equal(second.ok, false);
    assert.equal(second.error.code, "NEEDS_USER_CONFIRM");
  });

  it("user-closed with matching env + confirm_challenge_id → ok, challenge removed, NDJSON", async () => {
    const first = await handleParadiusSessionComplete(
      { session_id: "esc-6", outcome: "user-closed" },
      root,
    );
    assert.equal(first.ok, false);
    assert.ok("challenge_id" in first.error);
    const id = first.error.challenge_id;
    assert.ok(typeof id === "string");
    process.env.PARADIUS_CONFIRM_USER_CLOSE = id;
    const second = await handleParadiusSessionComplete(
      { session_id: "esc-6", outcome: "user-closed", confirm_challenge_id: id },
      root,
    );
    assert.equal(second.ok, true);
    await assert.rejects(
      async () => readFile(join(root, ".cursor-session", "close-challenges", `${id}.json`), "utf8"),
      (e) => e.code === "ENOENT",
    );
    const nd = join(root, ".cursor-session", "logs-test", "paradius.ndjson");
    const logText = await readFile(nd, "utf8");
    assert.match(logText, /session\.user_close_confirmed/);
  });

  it("PARADIUS_ALLOW_ESCAPE_HATCHES=true: force-closed without reason succeeds", async () => {
    process.env.PARADIUS_ALLOW_ESCAPE_HATCHES = "true";
    const r = await handleParadiusSessionComplete(
      { session_id: "esc-7", outcome: "force-closed" },
      root,
    );
    assert.equal(r.ok, true);
  });

  it("gates-passed path unchanged when gates satisfied", async () => {
    const sid = "esc-gates";
    await mkdir(join(root, ".cursor-session", sid, "breadcrumbs"), { recursive: true });
    await mkdir(join(root, ".cursor-session", "budget"), { recursive: true });
    const { writeBudget } = await import("../../dist/config/budget.mjs");
    await writeBudget(root, sid, {
      session_id: sid,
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
    await writeFile(
      join(root, ".cursor-session", sid, "breadcrumbs", "001_code-reviewer.md"),
      "---\nrole: code-reviewer\n---\n",
    );
    await writeFile(
      join(root, ".cursor-session", sid, "breadcrumbs", "002_verifier.md"),
      "---\nrole: verifier\n---\n",
    );
    const noop = process.platform === "win32" ? "cmd /c exit 0" : "sh -c 'exit 0'";
    await writeFile(
      join(root, ".paradius-precompletion.json"),
      JSON.stringify({ command: noop, timeout_ms: 5000, required: true }),
    );
    const result = await handleParadiusSessionComplete(
      { session_id: sid, outcome: "gates-passed" },
      root,
    );
    assert.equal(result.ok, true);
  });
});
