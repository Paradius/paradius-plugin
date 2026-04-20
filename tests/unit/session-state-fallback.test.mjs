import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UNKNOWN_SESSION_ID,
  generateDispatchId,
  resolveSessionId,
  sessionDir,
} from "../../dist/lib/session-state.mjs";

describe("resolveSessionId — unknown fallback (P1)", () => {
  it("returns 'unknown' when PARADIUS_SESSION_ID is an empty string", () => {
    const id = resolveSessionId({ PARADIUS_SESSION_ID: "" });
    assert.equal(id, UNKNOWN_SESSION_ID);
    assert.equal(id, "unknown");
  });

  it("returns 'unknown' when PARADIUS_SESSION_ID is only whitespace", () => {
    const id = resolveSessionId({ PARADIUS_SESSION_ID: "   " });
    assert.equal(id, "unknown");
  });

  it("returns 'unknown' when env is unset entirely", () => {
    const id = resolveSessionId({});
    assert.equal(id, "unknown");
  });

  it("returns the env value unchanged when it is a valid session id", () => {
    const id = resolveSessionId({ PARADIUS_SESSION_ID: "sess-1234" });
    assert.equal(id, "sess-1234");
  });

  it("is deterministic across back-to-back calls without env (no UUID minting)", () => {
    const a = resolveSessionId({});
    const b = resolveSessionId({});
    const c = resolveSessionId({});
    assert.equal(a, "unknown");
    assert.equal(b, "unknown");
    assert.equal(c, "unknown");
  });

  it("falls back to 'unknown' on a malformed env value (after stderr warn)", () => {
    const id = resolveSessionId({ PARADIUS_SESSION_ID: "../evil" });
    assert.equal(id, "unknown");
  });
});

describe("resolveSessionId — explicit override + strict mode", () => {
  it("honors opts.explicitId over env", () => {
    const id = resolveSessionId({ PARADIUS_SESSION_ID: "env-one" }, { explicitId: "override-two" });
    assert.equal(id, "override-two");
  });

  it("rejects an invalid explicitId with InvalidSessionIdError", () => {
    assert.throws(() => resolveSessionId({}, { explicitId: "../escape" }), /INVALID_SESSION_ID/);
  });

  it("throws instead of using the sentinel when allowUnknownFallback is false", () => {
    assert.throws(
      () => resolveSessionId({}, { allowUnknownFallback: false }),
      /INVALID_SESSION_ID/,
    );
  });
});

describe("sessionDir('unknown', cwd) — hook/dispatcher consistency", () => {
  it("resolves to .cursor-session/unknown (the same path the hook computes)", () => {
    const p = sessionDir("unknown", "/tmp/ws");
    assert.equal(p, "/tmp/ws/.cursor-session/unknown");
  });

  it("accepts the sentinel via sessionDir without throwing", () => {
    assert.doesNotThrow(() => sessionDir(UNKNOWN_SESSION_ID, "/tmp/ws"));
  });
});

describe("generateDispatchId — still mints unique UUIDs", () => {
  it("returns a v4-shaped UUID string", () => {
    const id = generateDispatchId();
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it("returns a distinct value on every call", () => {
    const ids = new Set();
    for (let i = 0; i < 25; i += 1) ids.add(generateDispatchId());
    assert.equal(ids.size, 25);
  });
});
