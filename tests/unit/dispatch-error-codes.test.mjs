import assert from "node:assert/strict";
import { test } from "node:test";
import { handleParadiusDispatch } from "../../dist/mcp-server/tools/paradius-dispatch.mjs";

test("missing required task field yields INVALID_ARGUMENT (not INVALID_ROLE)", async () => {
  const r = await handleParadiusDispatch({ role: "implementer" });
  assert.equal(r.ok, false);
  assert.equal(r.error?.code, "INVALID_ARGUMENT");
});

test("unknown role yields INVALID_ROLE", async () => {
  const r = await handleParadiusDispatch({ role: "made-up-role", task: "x" });
  assert.equal(r.ok, false);
  assert.equal(r.error?.code, "INVALID_ROLE");
});
