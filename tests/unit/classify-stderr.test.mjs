import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyStderr } from "../../dist/dispatcher/classify-stderr.mjs";

/**
 * The fixture bodies are verbatim samples we captured in real sessions:
 *   - The Cursor Ultra usage-limit line (Bug 16 reproduction).
 *   - Common auth / network errors the CLI emits.
 *
 * Patterns are intentionally liberal (case-insensitive, tolerant to
 * surrounding noise from our readline accumulator) so adding a fresh fixture
 * here catches regressions when cursor-agent rephrases messages.
 */

describe("classifyStderr", () => {
  it("returns UNKNOWN for an empty tail", () => {
    const c = classifyStderr([]);
    assert.equal(c.category, "UNKNOWN");
    assert.equal(c.matched.length, 0);
  });

  it("classifies Cursor Ultra usage-limit line as CLI_RATE_LIMITED", () => {
    const tail = [
      "b: You've hit your usage limit You've saved $622 on API model usage this month with Ultra. Switch to a different model or set a Spend Limit to continue with Sonnet. Your usage limits will reset when your monthly cycle ends on 5/10/2026.",
    ];
    const c = classifyStderr(tail);
    assert.equal(c.category, "CLI_RATE_LIMITED");
    assert.match(c.hint, /FALLBACK/);
    assert.match(c.hint, /paradius-auth-cli/);
    assert.equal(c.matched.length, 1);
  });

  it("classifies generic 429 Too Many Requests as CLI_RATE_LIMITED", () => {
    const c = classifyStderr(["HTTP/1.1 429 Too Many Requests"]);
    assert.equal(c.category, "CLI_RATE_LIMITED");
  });

  it("classifies rate-limit with hyphen spelling", () => {
    const c = classifyStderr(["error: account is rate-limited until tomorrow"]);
    assert.equal(c.category, "CLI_RATE_LIMITED");
  });

  it("classifies 'Not authenticated' as CLI_UNAUTHENTICATED", () => {
    const c = classifyStderr(["error: not authenticated. Please run cursor-agent login."]);
    assert.equal(c.category, "CLI_UNAUTHENTICATED");
    assert.match(c.hint, /paradius-auth-cli/);
  });

  it("classifies 401 Unauthorized as CLI_UNAUTHENTICATED", () => {
    const c = classifyStderr(["HTTP/2 401 Unauthorized", 'body: "invalid token"']);
    assert.equal(c.category, "CLI_UNAUTHENTICATED");
  });

  it("classifies 'Sign in to continue' prompt as CLI_UNAUTHENTICATED", () => {
    const c = classifyStderr(["Sign in to continue using Cursor."]);
    assert.equal(c.category, "CLI_UNAUTHENTICATED");
  });

  it("classifies ECONNREFUSED as CLI_NETWORK", () => {
    const c = classifyStderr([
      "Error: connect ECONNREFUSED 127.0.0.1:8443",
      "    at TCPConnectWrap.afterConnect",
    ]);
    assert.equal(c.category, "CLI_NETWORK");
  });

  it("classifies ENOTFOUND as CLI_NETWORK", () => {
    const c = classifyStderr(["getaddrinfo ENOTFOUND api.cursor.sh"]);
    assert.equal(c.category, "CLI_NETWORK");
  });

  it("classifies 'fetch failed' as CLI_NETWORK", () => {
    const c = classifyStderr([
      "TypeError: fetch failed",
      "cause: Error: unable to verify the first certificate",
    ]);
    assert.equal(c.category, "CLI_NETWORK");
  });

  it("returns UNKNOWN for unrelated stderr (e.g. assertion error)", () => {
    const c = classifyStderr(["AssertionError [ERR_ASSERTION]: expected true to be false"]);
    assert.equal(c.category, "UNKNOWN");
    assert.match(c.hint, /PARADIUS_DEBUG/);
  });

  it("rate-limit wins over auth when both phrases are present (order sensitivity)", () => {
    // If the CLI helpfully says "Sign in to upgrade your rate limit", we
    // want the RATE_LIMITED classification (it's more actionable than
    // "go log in") because the user's actual problem is the quota.
    const c = classifyStderr([
      "You've hit your usage limit.",
      "Sign in to upgrade your plan to continue.",
    ]);
    assert.equal(c.category, "CLI_RATE_LIMITED");
    assert.equal(c.matched.length, 1);
  });

  it("collects every line that matched the firing rule", () => {
    const c = classifyStderr([
      "Warning: rate limit approaching.",
      "Your usage limits will reset soon.",
      "Not related to failure.",
    ]);
    assert.equal(c.category, "CLI_RATE_LIMITED");
    assert.equal(c.matched.length, 2);
  });
});
