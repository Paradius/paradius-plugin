import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPrompt } from "../../dist/dispatcher/prompt.mjs";

describe("buildPrompt", () => {
  it("builds one text block with profile/role/task markers", () => {
    const prompt = buildPrompt({
      roleName: "code-reviewer",
      roleBodyMd: "You review code.",
      profile: "simpl",
      rules: "Rule A",
      task: "review this",
      contextFiles: ["src/a.ts", "src/b.ts"],
    });
    assert.equal(typeof prompt, "string");
    assert.match(prompt, /\[PARADIUS_ACTIVE_PROFILE=simpl\]/);
    assert.match(prompt, /\[ROLE=code-reviewer\]/);
    assert.match(prompt, /\[TASK\]\nreview this/);
  });

  it("omits CONTEXT_FILES section when no context files are provided", () => {
    const prompt = buildPrompt({
      roleName: "explore",
      roleBodyMd: "body",
      profile: "core",
      rules: "r",
      task: "t",
      contextFiles: [],
    });
    assert.equal(prompt.includes("[CONTEXT_FILES]"), false);
  });

  it("keeps empty rules stub markers", () => {
    const prompt = buildPrompt({
      roleName: "explore",
      roleBodyMd: "body",
      profile: "core",
      rules: "",
      task: "t",
      contextFiles: [],
    });
    assert.match(prompt, /\[PARADIUS_RULES_START\]\n\n\[PARADIUS_RULES_END\]/);
  });
});
