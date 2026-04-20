import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveRoleConfig } from "../../dist/config/roles/resolver.mjs";

test("code-reviewer + pack flutter injects flutter rules", () => {
  const cfg = resolveRoleConfig("code-reviewer", "flutter");
  assert.ok(cfg);
  assert.ok(cfg.rules.includes("core"));
  assert.ok(cfg.rules.includes("flutter"));
});

test("code-reviewer + pack kotlin-spring injects kotlin+spring+simpl-spring rules", () => {
  const cfg = resolveRoleConfig("code-reviewer", "kotlin-spring");
  assert.ok(cfg);
  assert.ok(cfg.rules.includes("kotlin"));
  assert.ok(cfg.rules.includes("spring"));
  assert.ok(cfg.rules.includes("simpl-spring"));
});

test("code-reviewer + pack core returns base rules only", () => {
  const cfg = resolveRoleConfig("code-reviewer", "core");
  assert.ok(cfg);
  assert.deepEqual(cfg.rules, ["core"]);
});
