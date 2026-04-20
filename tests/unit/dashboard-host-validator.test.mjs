import assert from "node:assert/strict";
import { test } from "node:test";
import { isHostAllowed } from "../../dist/dashboard/auth.mjs";

for (const h of [
  "127.0.0.1",
  "127.0.0.1:51234",
  "localhost",
  "localhost:51234",
  "[::1]",
  "[::1]:51234",
]) {
  test(`allows ${h}`, () => assert.equal(isHostAllowed(h, 51234), true));
}

for (const h of [
  "evil.example",
  "evil.example:51234",
  "127.0.0.2",
  "localhost.evil.example",
  "",
  undefined,
]) {
  test(`rejects ${JSON.stringify(h)}`, () => assert.equal(isHostAllowed(h, 51234), false));
}

test("port mismatch rejected even on loopback", () => {
  assert.equal(isHostAllowed("127.0.0.1:99999", 51234), false);
});
