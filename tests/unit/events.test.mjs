import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createStreamAccumulator } from "../../dist/dispatcher/events.mjs";

describe("createStreamAccumulator (print)", () => {
  it("accumulates assistant deltas (only those with timestamp_ms)", () => {
    const { accumulator, handleEvent } = createStreamAccumulator({ readonly: false });
    const base = {
      type: "assistant",
      session_id: "s",
      message: { role: "assistant", content: [{ type: "text", text: "" }] },
    };
    handleEvent({
      ...base,
      timestamp_ms: 1,
      message: { role: "assistant", content: [{ type: "text", text: "Mock " }] },
    });
    handleEvent({
      ...base,
      timestamp_ms: 2,
      message: { role: "assistant", content: [{ type: "text", text: "response." }] },
    });
    handleEvent({
      ...base,
      message: { role: "assistant", content: [{ type: "text", text: "Mock response." }] },
    });
    assert.equal(accumulator.text, "Mock response.");
  });

  it("tool_call editToolCall with readonly true triggers cancelRequested", () => {
    const { accumulator, handleEvent } = createStreamAccumulator({ readonly: true });
    const res = handleEvent({
      type: "tool_call",
      subtype: "started",
      call_id: "c1",
      tool_call: { editToolCall: { args: {} } },
      session_id: "s",
    });
    assert.equal(res.cancelRequested, true);
    assert.equal(accumulator.editDetected, true);
  });

  it("tool_call readToolCall with readonly true does not cancel", () => {
    const { handleEvent } = createStreamAccumulator({ readonly: true });
    const res = handleEvent({
      type: "tool_call",
      subtype: "started",
      call_id: "c1",
      tool_call: { readToolCall: { args: {} } },
      session_id: "s",
    });
    assert.equal(res.cancelRequested, false);
  });

  it("result event sets stopReason and usage", () => {
    const { accumulator, handleEvent } = createStreamAccumulator({ readonly: false });
    handleEvent({
      type: "result",
      subtype: "success",
      is_error: false,
      session_id: "s",
      result: "done",
      usage: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 1, cacheWriteTokens: 0 },
    });
    assert.equal(accumulator.stopReason, "success");
    assert.deepEqual(accumulator.usage, { input: 10, output: 2, cacheRead: 1 });
  });
});
