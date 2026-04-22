import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ROLES } from "../../dist/config/roles/index.mjs";
import { CLI_MODEL_IDS, resolveModelId } from "../../dist/config/workspace/models.mjs";

describe("model aliases", () => {
  it("every alias resolves to a non-empty short-id", () => {
    for (const alias of Object.keys(CLI_MODEL_IDS)) {
      const id = resolveModelId(alias);
      assert.ok(id && typeof id === "string", `alias ${alias} resolves to falsy`);
    }
  });

  it("every role's model is a known alias", () => {
    for (const [name, cfg] of Object.entries(ROLES)) {
      assert.ok(cfg.model in CLI_MODEL_IDS, `role ${name} uses unknown alias ${String(cfg.model)}`);
    }
  });

  it("no non-FALLBACK aliases collide to same short-id (catches fallback regression)", () => {
    // FALLBACK is the one alias that is DESIGNED to duplicate another slug by
    // default (it's the safety-net tier). Duplicates among primary aliases
    // would still indicate a misconfiguration, so we only allow FALLBACK to
    // collide.
    const seen = new Map();
    for (const [alias, id] of Object.entries(CLI_MODEL_IDS)) {
      if (alias === "FALLBACK") continue;
      if (seen.has(id)) {
        assert.fail(`alias ${alias} and ${seen.get(id)} both map to ${id} (fallback regression?)`);
      }
      seen.set(id, alias);
    }
  });
});

describe("alias slug contracts", () => {
  // Fail loudly if someone accidentally points COMPOSER or FALLBACK back at a
  // slower slug. This is the single source of truth for which concrete cursor-
  // agent model answers to those aliases.
  it("COMPOSER alias resolves to composer-2-fast", () => {
    assert.equal(CLI_MODEL_IDS.COMPOSER, "composer-2-fast");
    assert.equal(resolveModelId("COMPOSER"), "composer-2-fast");
  });

  it("FALLBACK alias resolves to composer-2-fast", () => {
    assert.equal(CLI_MODEL_IDS.FALLBACK, "composer-2-fast");
    assert.equal(resolveModelId("FALLBACK"), "composer-2-fast");
  });
});
