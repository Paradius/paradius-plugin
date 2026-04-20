import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PARADIUS_DASHBOARD_TOOL } from "../../dist/mcp-server/tools/paradius-dashboard.mjs";
import { PARADIUS_DISPATCH_TOOL } from "../../dist/mcp-server/tools/paradius-dispatch.mjs";
import { PARADIUS_RECOVER_SESSION_TOOL } from "../../dist/mcp-server/tools/paradius-recover.mjs";
import { PARADIUS_SESSION_COMPLETE_TOOL } from "../../dist/mcp-server/tools/paradius-session-complete.mjs";

const SERVER_BUNDLE = fileURLToPath(new URL("../../dist/mcp-server.mjs", import.meta.url));

describe("mcp server tool constants", () => {
  it("paradius_session_complete exposes its expected name", () => {
    assert.equal(PARADIUS_SESSION_COMPLETE_TOOL.name, "paradius_session_complete");
  });

  it("paradius_session_complete requires session_id", () => {
    assert.ok(
      PARADIUS_SESSION_COMPLETE_TOOL.inputSchema.required.includes("session_id"),
      "session_id should be in required[]",
    );
  });

  it("dispatch, recover, and dashboard tool names are stable", () => {
    assert.equal(PARADIUS_DISPATCH_TOOL.name, "paradius_dispatch");
    assert.equal(PARADIUS_RECOVER_SESSION_TOOL.name, "paradius_recover_session");
    assert.equal(PARADIUS_DASHBOARD_TOOL.name, "paradius_dashboard");
  });
});

describe("mcp server registration (bundle smoke)", () => {
  it("bundled server references all tool names and handlers", async () => {
    const bundle = await readFile(SERVER_BUNDLE, "utf8");
    for (const toolName of [
      "paradius_dispatch",
      "paradius_recover_session",
      "paradius_session_complete",
      "paradius_dashboard",
    ]) {
      assert.ok(bundle.includes(toolName), `server bundle should reference ${toolName}`);
    }
    for (const handler of [
      "handleParadiusDispatch",
      "handleParadiusRecoverSession",
      "handleParadiusSessionComplete",
      "handleParadiusDashboard",
    ]) {
      assert.ok(bundle.includes(handler), `server bundle should reference ${handler}`);
    }
  });
});
