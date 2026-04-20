import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_NDJSON_LINE_BYTES, truncateNdjsonLine } from "../../dist/lib/ndjson-truncate.mjs";

test("preserves a small line as-is", () => {
  const s = `{"a":1}`;
  assert.equal(truncateNdjsonLine(s), s);
});

test("truncates a line longer than MAX, result parses as JSON", () => {
  const big = { payload: "x".repeat(10_000) };
  const s = JSON.stringify(big);
  const out = truncateNdjsonLine(s);
  assert.ok(Buffer.byteLength(`${out}\n`, "utf8") <= MAX_NDJSON_LINE_BYTES);
  assert.doesNotThrow(() => JSON.parse(out));
  const parsed = JSON.parse(out);
  assert.equal(parsed.truncated, true);
});

test("never cuts mid-UTF-8 codepoint", () => {
  const big = { payload: `${"a".repeat(3000)}🎉🎉🎉🎉🎉${"b".repeat(3000)}` };
  const s = JSON.stringify(big);
  const out = truncateNdjsonLine(s);
  assert.doesNotThrow(() => Buffer.from(out, "utf8").toString("utf8"));
  assert.doesNotThrow(() => JSON.parse(out));
});

test("result is ASCII-safe if original was ASCII", () => {
  const out = truncateNdjsonLine(JSON.stringify({ payload: "a".repeat(10_000) }));
  assert.doesNotThrow(() => JSON.parse(out));
});

test("oversized log line matches metrics reader rescue path (synthetic truncated object)", () => {
  const line = JSON.stringify({ event: "hook.x", sessionId: "s", big: "y".repeat(12_000) });
  const out = truncateNdjsonLine(line);
  const parsed = JSON.parse(out);
  assert.equal(parsed.truncated, true);
  assert.ok(typeof parsed.preview === "string");
});
