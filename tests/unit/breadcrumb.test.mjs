import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeBreadcrumb } from "../../dist/lib/breadcrumb.mjs";
import { resolveSessionId } from "../../dist/lib/session-state.mjs";

describe("session-state", () => {
  it("returns explicit PARADIUS_SESSION_ID from env", () => {
    assert.equal(resolveSessionId({ PARADIUS_SESSION_ID: "abc" }), "abc");
  });

  it("falls back to 'unknown' sentinel when env is missing", () => {
    // Behavior change (P1 fix): resolveSessionId no longer mints a fresh UUID
    // on missing env — both hook and dispatcher must resolve to "unknown" so
    // budget caps are shared.
    const id = resolveSessionId({});
    assert.equal(id, "unknown");
  });
});

describe("writeBreadcrumb", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-breadcrumbs-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("increments filename sequence and writes expected keys", async () => {
    const firstPath = await writeBreadcrumb({
      sessionDir: root,
      role: "explore",
      taskAbbrev: "probe",
      acpSessionId: "sid-1",
      model: "gpt-5-mini[]",
      modeId: "ask",
      durationMs: 12,
      usage: { input: 1, output: 2, cacheRead: 3 },
      toolCalls: 0,
      stopReason: "end_turn",
    });
    const secondPath = await writeBreadcrumb({
      sessionDir: root,
      role: "explore",
      taskAbbrev: "probe 2",
      acpSessionId: "sid-2",
      model: "gpt-5-mini[]",
      modeId: "ask",
      durationMs: 20,
      usage: { input: 0, output: 0, cacheRead: 0 },
      toolCalls: 1,
      stopReason: "cancelled",
    });
    assert.match(firstPath, /001-dispatch-explore-/);
    assert.match(secondPath, /002-dispatch-explore-/);
    const firstContents = await readFile(firstPath, "utf8");
    assert.match(firstContents, /role: explore/);
    assert.match(firstContents, /model: gpt-5-mini\[\]/);
    assert.match(firstContents, /durationMs: 12/);
    assert.match(firstContents, /stopReason: end_turn/);
  });
});
