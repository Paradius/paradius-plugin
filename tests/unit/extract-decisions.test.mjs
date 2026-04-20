import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  tryParseDecisionsFromAssistantText,
  tryParsePlanFromAssistantText,
} from "../../dist/dispatcher/extract-plan.mjs";

describe("tryParseDecisionsFromAssistantText", () => {
  it("returns undefined when no json fence", () => {
    assert.equal(tryParseDecisionsFromAssistantText("just prose"), undefined);
  });

  it("parses fenced json with decisions array", () => {
    const text = `Intro\n\n\`\`\`json\n{"decisions": ["a", "b"]}\n\`\`\`\n`;
    assert.deepEqual(tryParseDecisionsFromAssistantText(text), ["a", "b"]);
  });

  it("returns undefined for empty decisions array", () => {
    const text = `\`\`\`json\n{"decisions": []}\n\`\`\``;
    assert.equal(tryParseDecisionsFromAssistantText(text), undefined);
  });

  it("filters whitespace-only strings", () => {
    const text = `\`\`\`json\n{"decisions": ["  ", "valid"]}\n\`\`\``;
    assert.deepEqual(tryParseDecisionsFromAssistantText(text), ["valid"]);
  });

  it("filters non-string entries", () => {
    const text = `\`\`\`json\n{"decisions": [1, 2, "x"]}\n\`\`\``;
    assert.deepEqual(tryParseDecisionsFromAssistantText(text), ["x"]);
  });

  it("uses last json block when multiple", () => {
    const text = `\`\`\`json\n{"decisions": ["first"]}\n\`\`\` more \`\`\`json\n{"decisions": ["last"]}\n\`\`\``;
    assert.deepEqual(tryParseDecisionsFromAssistantText(text), ["last"]);
  });

  it("extracts decisions alongside plan in same block", () => {
    const text = `\`\`\`json\n{"plan":{"path":"p.md","subtasks":[{"id":"1","title":"T"}]},"decisions":["x"]}\n\`\`\``;
    assert.deepEqual(tryParseDecisionsFromAssistantText(text), ["x"]);
    const plan = tryParsePlanFromAssistantText(text);
    assert.ok(plan);
    assert.equal(plan.path, "p.md");
  });

  it("returns undefined for malformed json in fence", () => {
    assert.equal(tryParseDecisionsFromAssistantText("```json\n{broken\n```"), undefined);
  });
});
