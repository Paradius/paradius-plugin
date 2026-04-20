import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SESSION_ID_MAX_LEN,
  SESSION_ID_RE,
  assertSessionId,
  isValidSessionId,
} from "../../dist/lib/session-id.mjs";

test("accepts typical session ids", () => {
  for (const id of [
    "sess-abc123",
    "sess-lrs123xx",
    "20260419-feature-login",
    "a",
    "A".repeat(64),
  ]) {
    assert.ok(isValidSessionId(id), `rejected ${id}`);
  }
});

test("rejects path-traversal shapes", () => {
  for (const bad of [
    "../../outside",
    "..",
    "foo/bar",
    "foo\\bar",
    "\u0000foo",
    "foo\nbar",
    "",
    "-leading-dash",
    ".leading-dot",
    "A".repeat(65),
  ]) {
    assert.equal(isValidSessionId(bad), false, `accepted ${JSON.stringify(bad)}`);
  }
});

test("assertSessionId throws with INVALID_SESSION_ID", () => {
  try {
    assertSessionId("../../x");
    assert.fail("should throw");
  } catch (err) {
    assert.match(String(err.message), /INVALID_SESSION_ID/);
  }
});

test("SESSION_ID_RE and SESSION_ID_MAX_LEN exported for schema reuse", () => {
  assert.ok(SESSION_ID_RE instanceof RegExp);
  assert.equal(SESSION_ID_MAX_LEN, 64);
});
