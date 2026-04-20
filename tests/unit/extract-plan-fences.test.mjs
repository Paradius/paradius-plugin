import assert from "node:assert/strict";
import { test } from "node:test";
import { tryParseDecisionsFromAssistantText } from "../../dist/dispatcher/extract-plan.mjs";

test("parses paradius-decisions fence (preferred)", () => {
  const t = [
    "some prose",
    "```paradius-decisions",
    JSON.stringify({ decisions: ["use zod", "lock file"] }),
    "```",
  ].join("\n");
  assert.deepEqual(tryParseDecisionsFromAssistantText(t), ["use zod", "lock file"]);
});

test("paradius-decisions wins over json fence", () => {
  const t = [
    "```json",
    JSON.stringify({ decisions: ["A"] }),
    "```",
    "```paradius-decisions",
    JSON.stringify({ decisions: ["B"] }),
    "```",
  ].join("\n");
  assert.deepEqual(tryParseDecisionsFromAssistantText(t), ["B"]);
});

test("falls back to json fence when no paradius-decisions present", () => {
  const t = ["```json", JSON.stringify({ decisions: ["C"] }), "```"].join("\n");
  assert.deepEqual(tryParseDecisionsFromAssistantText(t), ["C"]);
});

test("returns undefined on malformed payload", () => {
  const t = "```paradius-decisions\nnot-json\n```";
  assert.equal(tryParseDecisionsFromAssistantText(t), undefined);
});

test("caps decisions array length at 50", () => {
  const many = Array.from({ length: 60 }, (_, i) => `d${i}`);
  const t = `\`\`\`paradius-decisions\n${JSON.stringify({ decisions: many })}\n\`\`\``;
  const out = tryParseDecisionsFromAssistantText(t);
  assert.equal(out.length, 50);
});

test("caps individual decision length at 1024", () => {
  const big = "x".repeat(2000);
  const t = `\`\`\`paradius-decisions\n${JSON.stringify({ decisions: [big] })}\n\`\`\``;
  const out = tryParseDecisionsFromAssistantText(t);
  assert.equal(out[0].length, 1024);
});
