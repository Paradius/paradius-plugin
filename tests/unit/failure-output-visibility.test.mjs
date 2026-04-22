import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { failureOutput } from "../../dist/dispatcher/dispatch-output.mjs";

describe("failureOutput (Bug 16 visibility)", () => {
  it("defaults duration_ms to 0 when not supplied", () => {
    const out = failureOutput("UNKNOWN", "agent exited 1 signal null");
    assert.equal(out.ok, false);
    assert.equal(out.duration_ms, 0);
    assert.equal(out.error?.code, "UNKNOWN");
  });

  it("preserves duration_ms when the caller supplies it", () => {
    const out = failureOutput("UNKNOWN", "agent exited 1 signal null", {
      duration_ms: 12_345,
    });
    assert.equal(out.duration_ms, 12_345);
  });

  it("forwards non_json_stdout_tail and stderr_tail when non-empty", () => {
    const out = failureOutput("UNKNOWN", "agent exited 1 signal null", {
      duration_ms: 5,
      error: {
        code: "UNKNOWN",
        message: "agent exited 1 signal null",
        non_json_stdout_tail: ["not json"],
        stderr_tail: ["Error: could not authenticate", "use cursor-agent login"],
      },
    });
    assert.deepEqual(out.error?.non_json_stdout_tail, ["not json"]);
    assert.deepEqual(out.error?.stderr_tail, [
      "Error: could not authenticate",
      "use cursor-agent login",
    ]);
  });

  it("drops empty tails to keep the error object compact", () => {
    const out = failureOutput("TIMEOUT", "timeout awaiting agent", {
      duration_ms: 900_000,
      error: {
        code: "TIMEOUT",
        message: "timeout awaiting agent",
        non_json_stdout_tail: [],
        stderr_tail: [],
      },
    });
    assert.equal(out.error?.non_json_stdout_tail, undefined);
    assert.equal(out.error?.stderr_tail, undefined);
  });
});
