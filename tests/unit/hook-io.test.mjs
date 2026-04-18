import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import { emit, readStdinJson } from "../../dist/lib/hook-io.mjs";

describe("hook-io", () => {
  it("emit stringifies and writes JSON + newline", (t) => {
    const chunks = [];
    const orig = process.stdout.write.bind(process.stdout);
    process.stdout.write = (c) => {
      chunks.push(String(c));
      return true;
    };
    t.after(() => {
      process.stdout.write = orig;
    });
    emit({ permission: "deny", user_message: "nope" });
    assert.equal(chunks.join(""), '{"permission":"deny","user_message":"nope"}\n');
  });

  it("readStdinJson returns {} on empty stdin", async () => {
    const out = await readStdinJson(Readable.from([]));
    assert.deepEqual(out, {});
  });
});
