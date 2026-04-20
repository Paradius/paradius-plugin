import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DispatchInputSchema } from "../../dist/dispatcher/types.mjs";

describe("DispatchInputSchema subtask_id (MCP) → subtaskId (internal)", () => {
  const base = { role: "implementer", task: "Implement subtask 2.1" };

  it("parses input without subtask_id (optional)", () => {
    const parsed = DispatchInputSchema.parse(base);
    assert.equal(parsed.subtaskId, undefined);
  });

  it("strips bare subtaskId without normalizeMcpDispatchInput (use at MCP edge)", () => {
    const parsed = DispatchInputSchema.safeParse({ ...base, subtaskId: "2.1" });
    assert.equal(parsed.success, true);
    assert.equal(parsed.data.subtaskId, undefined);
  });

  it("accepts subtask_id and normalizes to subtaskId", () => {
    const parsed = DispatchInputSchema.parse({ ...base, subtask_id: "t-1" });
    assert.equal(parsed.subtaskId, "t-1");
  });

  it("rejects empty-string subtask_id", () => {
    assert.throws(() => DispatchInputSchema.parse({ ...base, subtask_id: "" }));
  });
});
