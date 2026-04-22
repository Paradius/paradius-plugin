import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";
import { CLI_MODEL_IDS } from "../../dist/config/workspace/models.mjs";

describe("plugin-implementer role", () => {
  it("is registered as an executor with the COMPOSER alias", () => {
    const r = ROLES_TABLE["plugin-implementer"];
    assert.ok(r, "plugin-implementer must be registered in ROLES_TABLE");
    assert.equal(r.tier, "executor");
    assert.equal(r.model, "COMPOSER");
    assert.equal(
      CLI_MODEL_IDS.COMPOSER,
      "composer-2-fast",
      "COMPOSER must resolve to composer-2-fast (cost target).",
    );
  });

  it("is gated to the dev repo via dev_repo_only (no elevated git perms — subagents never commit)", () => {
    const r = ROLES_TABLE["plugin-implementer"];
    assert.equal(r.dev_repo_only, true);
    assert.equal(r.git_scope, undefined);
    assert.equal(r.release_scope, undefined);
  });

  it("loads its body from agents/plugin-implementer.md", () => {
    const r = ROLES_TABLE["plugin-implementer"];
    assert.equal(r.body_path, "agents/plugin-implementer.md");
  });

  it("declares context7 plus paradius mcps for plugin work", () => {
    const r = ROLES_TABLE["plugin-implementer"];
    assert.ok(r.mcps.includes("paradius"), "paradius mcp expected");
    assert.ok(r.mcps.includes("context7"), "context7 mcp expected for library doc lookups");
  });
});
