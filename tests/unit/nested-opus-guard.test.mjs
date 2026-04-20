import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nestedOpusDenyForModelId } from "../../dist/lib/nested-opus-guard.mjs";

describe("nestedOpusDenyForModelId", () => {
  it("flags opus model ids", () => {
    assert.ok(nestedOpusDenyForModelId("claude-opus-4-7-thinking-high"));
    assert.ok(!nestedOpusDenyForModelId("claude-4.6-sonnet-medium-thinking"));
    assert.ok(!nestedOpusDenyForModelId("composer-2"));
  });
});
