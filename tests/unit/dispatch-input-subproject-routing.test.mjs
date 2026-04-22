import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DispatchInputSchema, normalizeMcpDispatchInput } from "../../dist/dispatcher/types.mjs";

describe("DispatchInputSchema subproject_cwd (MCP) → subprojectCwd (internal)", () => {
  const base = { role: "implementer", task: "Implement subtask 2.1" };

  it("parses input without subproject_cwd (optional)", () => {
    const parsed = DispatchInputSchema.parse(base);
    assert.equal(parsed.subprojectCwd, undefined);
  });

  it("accepts subproject_cwd and normalizes to subprojectCwd", () => {
    const parsed = DispatchInputSchema.parse({ ...base, subproject_cwd: "/abs/flo" });
    assert.equal(parsed.subprojectCwd, "/abs/flo");
  });

  it("rejects empty-string subproject_cwd", () => {
    assert.throws(() => DispatchInputSchema.parse({ ...base, subproject_cwd: "" }));
  });

  it("normalizeMcpDispatchInput maps camelCase subprojectCwd to snake_case", () => {
    const raw = { ...base, subprojectCwd: "/abs/flo" };
    const normalized = normalizeMcpDispatchInput(raw);
    const parsed = DispatchInputSchema.parse(normalized);
    assert.equal(parsed.subprojectCwd, "/abs/flo");
  });
});

describe("DispatchInputSchema routing_ack (MCP) → routingAck (internal)", () => {
  const base = { role: "implementer", task: "Fix bug X" };

  it("parses input without routing_ack (optional for schema — enforced by hook)", () => {
    const parsed = DispatchInputSchema.parse(base);
    assert.equal(parsed.routingAck, undefined);
  });

  it("accepts routing_ack and normalizes to routingAck", () => {
    const parsed = DispatchInputSchema.parse({
      ...base,
      routing_ack: "orchestrator:pattern-1-bug-fix",
    });
    assert.equal(parsed.routingAck, "orchestrator:pattern-1-bug-fix");
  });

  it("rejects routing_ack over 500 chars", () => {
    const longAck = `orchestrator:${"x".repeat(500)}`;
    assert.throws(() => DispatchInputSchema.parse({ ...base, routing_ack: longAck }));
  });

  it("normalizeMcpDispatchInput maps camelCase routingAck to snake_case", () => {
    const raw = { ...base, routingAck: "fast-exit:one-liner-comment" };
    const normalized = normalizeMcpDispatchInput(raw);
    const parsed = DispatchInputSchema.parse(normalized);
    assert.equal(parsed.routingAck, "fast-exit:one-liner-comment");
  });
});
