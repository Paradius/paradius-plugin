import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyIntent } from "../../dist/lib/intent-classify.mjs";

describe("classifyIntent", () => {
  it("role default_intent=read → read regardless of task", () => {
    assert.equal(classifyIntent("read", "implement login and write tests"), "read");
  });

  it("role default_intent=modify → modify", () => {
    assert.equal(classifyIntent("modify", "fix typo"), "modify");
  });

  it("ambiguous + modify keywords → modify", () => {
    assert.equal(classifyIntent("ambiguous", "create a new module"), "modify");
    assert.equal(classifyIntent("ambiguous", "write the new handler"), "modify");
    assert.equal(classifyIntent("ambiguous", "refactor the dispatcher"), "modify");
  });

  it("ambiguous + read-only task → read", () => {
    assert.equal(classifyIntent("ambiguous", "summarize the architecture"), "read");
  });
});
