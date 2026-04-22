import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveRole } from "../../dist/config/roles/index.mjs";
import { EDIT_KINDS, resolveEnforcement } from "../../dist/dispatcher/permissions.mjs";

describe("resolveEnforcement", () => {
  it("maps strict-read-only roles to plan + readonly (shell allowed, writes blocked)", () => {
    const enforcement = resolveEnforcement(resolveRole("explore"));
    assert.deepEqual(enforcement, { modeId: "plan", readonly: true });
  });

  it("maps standard policy roles to plan + readonly", () => {
    const enforcement = resolveEnforcement(resolveRole("verifier"));
    assert.deepEqual(enforcement, { modeId: "plan", readonly: true });
  });

  it("defaults undefined policy to agent + writable", () => {
    const enforcement = resolveEnforcement(resolveRole("implementer"));
    assert.deepEqual(enforcement, { modeId: "agent", readonly: false });
  });
});

describe("EDIT_KINDS", () => {
  it("contains destructive tool kinds watched by the safety net", () => {
    assert.ok(EDIT_KINDS.has("edit"));
    assert.ok(EDIT_KINDS.has("write"));
    assert.ok(EDIT_KINDS.has("create"));
  });

  it("excludes `shell` so read-only shell commands (git show, rg, ls) are not killed", () => {
    // Shell is policed by the `before-shell-mutator-deny` hook, not the event
    // stream. Including it here killed all shell indiscriminately in readonly
    // subagents and blocked git introspection.
    assert.ok(!EDIT_KINDS.has("shell"));
  });
});
