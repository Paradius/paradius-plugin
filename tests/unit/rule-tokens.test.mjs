import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CAPABILITIES } from "../../dist/config/workspace/capabilities.mjs";
import { PROFILES } from "../../dist/config/workspace/profiles.mjs";
import { RULE_TOKENS, RuleTokenSchema } from "../../dist/config/workspace/rule-tokens.mjs";

describe("RULE_TOKENS registry derivation", () => {
  it("always contains 'core'", () => {
    assert.ok(RULE_TOKENS.includes("core"));
  });

  it("contains a forced + optional token for every capability", () => {
    for (const name of Object.keys(CAPABILITIES)) {
      assert.ok(RULE_TOKENS.includes(name), `missing forced token "${name}"`);
      assert.ok(RULE_TOKENS.includes(`${name}?`), `missing optional token "${name}?"`);
    }
  });

  it("contains a forced + optional token for every profile except 'core'", () => {
    for (const profile of PROFILES) {
      if (profile === "core") continue;
      assert.ok(RULE_TOKENS.includes(profile), `missing forced profile token "${profile}"`);
      assert.ok(
        RULE_TOKENS.includes(`${profile}?`),
        `missing optional profile token "${profile}?"`,
      );
    }
  });

  it("does not double-count 'core' as a profile token", () => {
    assert.equal(
      RULE_TOKENS.filter((t) => t === "core").length,
      1,
      "'core' should appear exactly once (as the baseline token, not as a profile alias)",
    );
  });

  it("RuleTokenSchema accepts every published token and rejects foreign values", () => {
    for (const token of RULE_TOKENS) {
      assert.equal(RuleTokenSchema.parse(token), token);
    }
    assert.throws(
      () => RuleTokenSchema.parse("kotlin-typescript"),
      "unknown token should fail zod parse",
    );
    assert.throws(() => RuleTokenSchema.parse("flutter!"), "malformed suffix should fail");
    assert.throws(() => RuleTokenSchema.parse(""), "empty string should fail");
  });
});

describe("registry ↔ assets guard", () => {
  const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const rulesDir = join(pluginRoot, "assets", "rules");

  const pathExists = async (p) => {
    try {
      await access(p);
      return true;
    } catch {
      return false;
    }
  };

  it("every capability name has a matching assets/rules/<name>/ folder", async () => {
    for (const name of Object.keys(CAPABILITIES)) {
      const folder = join(rulesDir, name);
      assert.equal(
        await pathExists(folder),
        true,
        `missing folder for capability "${name}": expected ${folder}. Create assets/rules/${name}/ (add .gitkeep for now; Fase 5 fills content).`,
      );
    }
  });

  it("every profile name has a matching assets/rules/<name>/ folder", async () => {
    for (const profile of PROFILES) {
      const folder = join(rulesDir, profile);
      assert.equal(
        await pathExists(folder),
        true,
        `missing folder for profile "${profile}": expected ${folder}.`,
      );
    }
  });
});
