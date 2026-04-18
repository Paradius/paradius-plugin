import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  InvalidRoleError,
  ROLES,
  ROLE_NAMES,
  resolveRole,
} from "../../dist/config/roles/index.mjs";

describe("roles table", () => {
  it("contains the 16 expected roles (generalPurpose removed in favor of explicit role selection)", () => {
    assert.equal(ROLE_NAMES.length, 16, `expected 16 roles, got ${ROLE_NAMES.length}`);
    assert.ok(
      !ROLE_NAMES.includes("generalPurpose"),
      "generalPurpose was removed to force explicit role selection in v2",
    );
  });

  it("exposes the SIMPL architecture roles", () => {
    const mustHave = [
      "explore",
      "verifier",
      "code-reviewer",
      "implementer",
      "flutter-app-builder",
      "plugin-architect",
    ];
    for (const role of mustHave) {
      assert.ok(ROLE_NAMES.includes(role), `missing required role: ${role}`);
    }
  });

  it("resolveRole returns the full config for a known role", () => {
    const config = resolveRole("explore");
    assert.equal(config.model, "COMPOSER_FAST");
    assert.equal(config.permission_policy, "strict-read-only");
    assert.deepEqual(config.rules, ["core"]);
  });

  it("resolveRole throws InvalidRoleError for unknown roles", () => {
    assert.throws(
      () => resolveRole("not-a-role"),
      (err) => {
        assert.ok(err instanceof InvalidRoleError, "expected InvalidRoleError");
        assert.equal(err.code, "INVALID_ROLE");
        return true;
      },
    );
  });

  it("ROLES object is frozen (source of truth is immutable)", () => {
    assert.ok(Object.isFrozen(ROLES));
  });
});
