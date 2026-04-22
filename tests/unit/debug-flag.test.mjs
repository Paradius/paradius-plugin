import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isParadiusDebug } from "../../dist/lib/debug-flag.mjs";

describe("isParadiusDebug", () => {
  it("returns false when env var is unset", () => {
    assert.equal(isParadiusDebug({}), false);
  });

  it("returns false when env var is empty", () => {
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "" }), false);
  });

  it("returns false for falsy literals (0, false, no)", () => {
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "0" }), false);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "false" }), false);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "FALSE" }), false);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "no" }), false);
  });

  it("returns true for any truthy-looking value", () => {
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "1" }), true);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "true" }), true);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "yes" }), true);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "on" }), true);
  });

  it("trims whitespace before evaluating", () => {
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "  1  " }), true);
    assert.equal(isParadiusDebug({ PARADIUS_DEBUG: "   " }), false);
  });
});
