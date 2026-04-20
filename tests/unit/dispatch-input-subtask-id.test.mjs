import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DispatchInputSchema } from "../../dist/dispatcher/types.mjs";

describe("DispatchInputSchema subtaskId extension", () => {
  const base = { role: "implementer", task: "Implement subtask 2.1" };

  it("parses input without subtaskId (optional)", () => {
    const parsed = DispatchInputSchema.parse(base);
    assert.equal(parsed.subtaskId, undefined);
  });

  it("preserves subtaskId when provided", () => {
    const parsed = DispatchInputSchema.parse({ ...base, subtaskId: "2.1" });
    assert.equal(parsed.subtaskId, "2.1");
  });

  it("rejects empty-string subtaskId", () => {
    assert.throws(() => DispatchInputSchema.parse({ ...base, subtaskId: "" }));
  });
});
