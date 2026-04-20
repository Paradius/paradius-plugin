import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveSessionId, sessionDir } from "../../dist/lib/session-state.mjs";

test("sessionDir throws on invalid id", () => {
  assert.throws(() => sessionDir("../../outside", "/tmp/w"), /INVALID_SESSION_ID/);
});

test("sessionDir accepts valid id", () => {
  const p = sessionDir("sess-abc", "/tmp/w");
  assert.match(p, /\.cursor-session\/sess-abc$/);
});

test("resolveSessionId sanitizes env input", () => {
  const id = resolveSessionId({ PARADIUS_SESSION_ID: "sess-clean" });
  assert.equal(id, "sess-clean");
});

test("resolveSessionId rejects malformed env, falls back to 'unknown' sentinel", () => {
  // Behavior change (P1 fix): previously minted a fresh UUID. Now falls back
  // to the literal "unknown" so the hook and dispatcher agree on the budget
  // file path and the session cap cannot evaporate.
  const id = resolveSessionId({ PARADIUS_SESSION_ID: "../../bad" });
  assert.equal(id, "unknown");
});
