import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RULE_TOKENS, RuleTokenSchema } from "../../dist/config/workspace/rule-tokens.mjs";

describe("rule-tokens: kotlin/spring/simpl-spring derivation", () => {
  it("includes kotlin, spring, simpl-spring as required tokens", () => {
    assert.ok(RULE_TOKENS.includes("kotlin"));
    assert.ok(RULE_TOKENS.includes("spring"));
    assert.ok(RULE_TOKENS.includes("simpl-spring"));
  });

  it("includes kotlin?, spring?, simpl-spring? as optional tokens", () => {
    assert.ok(RULE_TOKENS.includes("kotlin?"));
    assert.ok(RULE_TOKENS.includes("spring?"));
    assert.ok(RULE_TOKENS.includes("simpl-spring?"));
  });

  it("still includes flutter + flutter?", () => {
    assert.ok(RULE_TOKENS.includes("flutter"));
    assert.ok(RULE_TOKENS.includes("flutter?"));
  });

  it("RuleTokenSchema accepts the new tokens", () => {
    assert.doesNotThrow(() => RuleTokenSchema.parse("kotlin"));
    assert.doesNotThrow(() => RuleTokenSchema.parse("spring?"));
    assert.doesNotThrow(() => RuleTokenSchema.parse("simpl-spring?"));
  });

  it("RuleTokenSchema rejects unknown tokens", () => {
    assert.throws(() => RuleTokenSchema.parse("kotlin-typescript"));
  });
});
