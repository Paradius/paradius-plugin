import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateTokens } from "../../dist/lib/token-estimate.mjs";

describe("estimateTokens", () => {
  it("uses ceil(length/4)", () => {
    assert.equal(estimateTokens(""), 0);
    assert.equal(estimateTokens("abcd"), 1);
    assert.equal(estimateTokens("abcde"), 2);
  });
});
