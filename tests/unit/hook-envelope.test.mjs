import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import { z } from "zod";
import { readStdinJson } from "../../dist/lib/hook-io.mjs";

function streamOf(s) {
  return Readable.from([s]);
}

describe("hook stdin envelope", () => {
  it("valid minimal envelope", async () => {
    const j = await readStdinJson(streamOf(JSON.stringify({ tool_name: "shell", tool_input: {} })));
    assert.equal(j.tool_name, "shell");
  });

  it("extra fields passthrough", async () => {
    const j = await readStdinJson(streamOf(JSON.stringify({ tool_name: "shell", x: 1 })));
    assert.equal(j.x, 1);
  });

  it("invalid tool_name type throws HOOK_ENVELOPE_INVALID", async () => {
    await assert.rejects(
      () => readStdinJson(streamOf(JSON.stringify({ tool_name: 123 }))),
      (e) => e instanceof Error && e.message.includes("HOOK_ENVELOPE_INVALID"),
    );
  });

  it("empty stdin returns {}", async () => {
    const j = await readStdinJson(streamOf(""));
    assert.deepEqual(j, {});
  });

  it("custom schema wins", async () => {
    const j = await readStdinJson(streamOf(JSON.stringify({ foo: "bar" })), {
      schema: z.object({ foo: z.string() }),
    });
    assert.deepEqual(j, { foo: "bar" });
  });
});
