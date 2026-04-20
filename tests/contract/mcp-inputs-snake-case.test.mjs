import assert from "node:assert/strict";
import { test } from "node:test";
import { DispatchInputSchema, normalizeMcpDispatchInput } from "../../dist/dispatcher/types.mjs";
import { PARADIUS_DISPATCH_TOOL } from "../../dist/mcp-server/tools/paradius-dispatch.mjs";

test("DispatchInputSchema maps snake_case subtask_id to subtaskId", () => {
  const r = DispatchInputSchema.safeParse({ role: "implementer", task: "x", subtask_id: "t-1" });
  assert.equal(r.success, true);
  assert.equal(r.data.subtaskId, "t-1");
});

test("normalizeMcpDispatchInput maps camelCase subtaskId to subtask_id (MCP boundary)", () => {
  const n = normalizeMcpDispatchInput({
    role: "implementer",
    task: "x",
    subtaskId: "t-1",
  });
  const r = DispatchInputSchema.safeParse(n);
  assert.equal(r.success, true);
  assert.equal(r.data.subtaskId, "t-1");
  const both = normalizeMcpDispatchInput({
    role: "implementer",
    task: "x",
    subtask_id: "a",
    subtaskId: "b",
  });
  const r2 = DispatchInputSchema.safeParse(both);
  assert.equal(r2.success, true);
  assert.equal(r2.data.subtaskId, "a");
});

test("JSON inputSchema lists subtask_id (canonical key)", () => {
  const props = PARADIUS_DISPATCH_TOOL.inputSchema.properties;
  assert.ok(props.subtask_id);
});
