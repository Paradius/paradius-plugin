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

  it("no alias collides to same short-id across distinct conceptual keys", () => {
    const seen = new Map();
    for (const [alias, id] of Object.entries(CLI_MODEL_IDS)) {
      if (seen.has(id)) {
        assert.fail(`alias ${alias} and ${seen.get(id)} both map to ${id} (fallback regression?)`);
      }
      seen.set(id, alias);
    }
  });
});
