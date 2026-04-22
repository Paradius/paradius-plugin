import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PrintRemoteError } from "../../dist/dispatcher/print-client.mjs";

describe("PrintRemoteError.stderrTail", () => {
  it("returns [] when stderr is undefined", () => {
    const err = new PrintRemoteError("boom");
    assert.deepEqual(err.stderrTail(), []);
  });

  it("splits on newlines, trims empties, keeps line order", () => {
    const err = new PrintRemoteError("boom", "line one\n\n  line two  \nline three\n");
    assert.deepEqual(err.stderrTail(), ["line one", "line two", "line three"]);
  });

  it("handles CRLF from Windows-ish child streams", () => {
    const err = new PrintRemoteError("boom", "a\r\nb\r\nc");
    assert.deepEqual(err.stderrTail(), ["a", "b", "c"]);
  });

  it("bounds the tail at 50 lines (last lines win)", () => {
    const lines = Array.from({ length: 80 }, (_, i) => `line-${String(i)}`);
    const err = new PrintRemoteError("boom", lines.join("\n"));
    const tail = err.stderrTail();
    assert.equal(tail.length, 50);
    assert.equal(tail[0], "line-30");
    assert.equal(tail[49], "line-79");
  });
});
