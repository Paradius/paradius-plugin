import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  PARADIUS_SESSION_COMPLETE_TOOL,
  handleParadiusSessionComplete,
} from "../../dist/mcp-server/tools/paradius-session-complete.mjs";

describe("paradius_session_complete tool", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-session-complete-tool-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("declares the expected tool name and required fields", () => {
    assert.equal(PARADIUS_SESSION_COMPLETE_TOOL.name, "paradius_session_complete");
    assert.ok(
      PARADIUS_SESSION_COMPLETE_TOOL.inputSchema.required.includes("session_id"),
      "session_id must be required",
    );
  });

  it("returns ok with a marker_path that includes .session.done", async () => {
    const result = await handleParadiusSessionComplete({ session_id: "sid-1" }, root);
    assert.equal(result.ok, true);
    assert.ok(result.marker_path.endsWith(".session.done"), result.marker_path);
  });

  it("returns INVALID_INPUT when session_id is missing", async () => {
    const result = await handleParadiusSessionComplete({}, root);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "INVALID_INPUT");
  });

  it("returns INVALID_INPUT when session_id is an empty string", async () => {
    const result = await handleParadiusSessionComplete({ session_id: "" }, root);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "INVALID_INPUT");
  });

  it("returns INVALID_INPUT for an unknown outcome value", async () => {
    const result = await handleParadiusSessionComplete(
      { session_id: "sid-2", outcome: "bogus" },
      root,
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "INVALID_INPUT");
  });

  it("writes the marker under <cwd>/.cursor-session/<session_id>/.session.done", async () => {
    const result = await handleParadiusSessionComplete({ session_id: "sid-3" }, root);
    assert.equal(result.ok, true);
    const expected = join(root, ".cursor-session", "sid-3", ".session.done");
    assert.equal(result.marker_path, expected);
  });

  it("marker JSON contains the outcome passed in", async () => {
    const result = await handleParadiusSessionComplete(
      { session_id: "sid-4", outcome: "gates-passed" },
      root,
    );
    assert.equal(result.ok, true);
    const body = JSON.parse(await readFile(result.marker_path, "utf8"));
    assert.equal(body.outcome, "gates-passed");
  });
});
