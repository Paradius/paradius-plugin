import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCliFailure } from "../../dist/dispatcher/enrich-failure.mjs";

/**
 * `buildCliFailure` is exercised without instantiating a real PrintClient:
 * we pass a hand-crafted object that quacks like `PrintRemoteError`. This
 * is intentional — the helper's contract is "given a PrintRemoteError-ish
 * thing, produce an EnrichedFailure", and covering it with a mock keeps
 * these tests pure/synchronous.
 */

function fakePrintRemoteError(stderr, nonJsonTail = []) {
  return {
    message: "cursor-agent exited non-zero",
    nonJsonTail,
    stderrTail: () => stderr,
  };
}

describe("buildCliFailure", () => {
  it("classifies rate-limit stderr and offers FALLBACK redispatch as the first action", () => {
    const pe = fakePrintRemoteError([
      "b: You've hit your usage limit. Switch to a different model or set a Spend Limit to continue with Sonnet.",
    ]);
    const enriched = buildCliFailure(new Error("agent exited 1"), "agent exited 1", pe);

    assert.equal(enriched.code, "CLI_RATE_LIMITED");
    assert.ok(enriched.hint);
    assert.ok(enriched.recovery);
    assert.equal(enriched.recovery.fallback_model, "FALLBACK");
    const actions = enriched.recovery.actions;
    assert.equal(actions[0].kind, "redispatch");
    assert.equal(actions[0].args.model_override, "FALLBACK");
    assert.ok(
      actions.some((a) => a.kind === "slash_command" && a.command === "/paradius-auth-cli"),
    );
    assert.ok(actions.some((a) => a.kind === "slash_command" && a.command === "/paradius-whoami"));
  });

  it("classifies unauthenticated stderr and offers auth-cli first", () => {
    const pe = fakePrintRemoteError(["error: not authenticated. please log in."]);
    const enriched = buildCliFailure(new Error("boom"), "boom", pe);

    assert.equal(enriched.code, "CLI_UNAUTHENTICATED");
    assert.equal(enriched.recovery.actions[0].kind, "slash_command");
    assert.equal(enriched.recovery.actions[0].command, "/paradius-auth-cli");
    // No fallback model: user needs to fix auth, not switch tiers.
    assert.equal(enriched.recovery.fallback_model, undefined);
  });

  it("classifies network stderr and offers plain redispatch without model override", () => {
    const pe = fakePrintRemoteError(["Error: connect ECONNREFUSED 127.0.0.1:8443"]);
    const enriched = buildCliFailure(new Error("boom"), "boom", pe);

    assert.equal(enriched.code, "CLI_NETWORK");
    assert.equal(enriched.recovery.actions.length, 1);
    assert.equal(enriched.recovery.actions[0].kind, "redispatch");
    assert.equal(enriched.recovery.actions[0].args.model_override, undefined);
  });

  it("falls back to UNKNOWN with no recovery when stderr is unparseable", () => {
    const pe = fakePrintRemoteError(["some internal panic nobody trained a regex on"]);
    const enriched = buildCliFailure(new Error("boom"), "boom", pe);

    assert.equal(enriched.code, "UNKNOWN");
    assert.equal(enriched.hint, undefined);
    assert.equal(enriched.recovery, undefined);
  });

  it("preserves stdoutTail and stderrTail verbatim", () => {
    const pe = fakePrintRemoteError(
      ["Sign in to continue using Cursor."],
      ["non-json stdout blob"],
    );
    const enriched = buildCliFailure(new Error("boom"), "boom", pe);

    assert.deepEqual(enriched.stdoutTail, ["non-json stdout blob"]);
    assert.deepEqual(enriched.stderrTail, ["Sign in to continue using Cursor."]);
  });

  it("uses fallbackMessage when no PrintRemoteError is available", () => {
    const enriched = buildCliFailure(new Error("cancelled before start"), "cancelled before start");

    assert.equal(enriched.code, "UNKNOWN");
    assert.equal(enriched.message, "cancelled before start");
    assert.deepEqual(enriched.stderrTail, []);
  });
});
