import assert from "node:assert/strict";
import { test } from "node:test";
import { DispatchInputObjectSchema } from "../../dist/dispatcher/types.mjs";
import { PARADIUS_DISPATCH_TOOL } from "../../dist/mcp-server/tools/paradius-dispatch.mjs";

test("JSON inputSchema and Zod DispatchInputObjectSchema have identical field names", () => {
  const jsonFields = Object.keys(PARADIUS_DISPATCH_TOOL.inputSchema.properties).sort();
  const zodFields = Object.keys(DispatchInputObjectSchema.shape).sort();
  assert.deepEqual(jsonFields, zodFields, "field sets differ");
});

test("both schemas mark 'role' and 'task' as required", () => {
  const jsonReq = [...PARADIUS_DISPATCH_TOOL.inputSchema.required].sort();
  assert.deepEqual(jsonReq, ["role", "task"].sort());
  const shape = DispatchInputObjectSchema.shape;
  for (const r of ["role", "task"]) {
    assert.ok(shape[r], `${r} absent from Zod shape`);
    const isOptional = shape[r].isOptional();
    assert.equal(isOptional, false, `${r} must be required in Zod`);
  }
});

test("JSON inputSchema includes subtask_id", () => {
  assert.ok(PARADIUS_DISPATCH_TOOL.inputSchema.properties.subtask_id);
});

test("optional Zod fields are optional in JSON schema (not in required)", () => {
  const req = new Set(PARADIUS_DISPATCH_TOOL.inputSchema.required);
  for (const key of ["context", "profile", "timeout_ms", "subtask_id", "decisions", "updater"]) {
    assert.equal(req.has(key), false, `${key} must not be in JSON required[]`);
    const z = DispatchInputObjectSchema.shape[key];
    assert.ok(z?.isOptional(), `${key} must be optional in Zod`);
  }
});
