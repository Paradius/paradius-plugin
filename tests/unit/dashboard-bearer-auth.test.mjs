import assert from "node:assert/strict";
import { test } from "node:test";
import { generateBearer, isBearerValid } from "../../dist/dashboard/auth.mjs";

test("generateBearer returns a 43-char base64url string", () => {
  const t = generateBearer();
  assert.equal(typeof t, "string");
  assert.match(t, /^[A-Za-z0-9_-]{43}$/);
});

test("isBearerValid compares with constant-time equality", () => {
  const t = generateBearer();
  assert.equal(isBearerValid(`Bearer ${t}`, t), true);
  assert.equal(isBearerValid("Bearer different", t), false);
  assert.equal(isBearerValid(undefined, t), false);
  assert.equal(isBearerValid(`bearer ${t}`, t), false, "case sensitive scheme");
  assert.equal(isBearerValid(t, t), false, "missing Bearer prefix");
});
