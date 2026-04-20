import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";
import { RoleConfigSchema } from "../../dist/config/roles/schema.mjs";

test("plugin-updater has release_scope=dev (parallel to legacy dev_repo_only)", () => {
  const u = ROLES_TABLE["plugin-updater"];
  assert.ok(u);
  assert.equal(u.release_scope, "dev");
});

test("kotlin-spring-release-manager has release_scope=customer", () => {
  const r = ROLES_TABLE["kotlin-spring-release-manager"];
  assert.ok(r);
  assert.equal(r.release_scope, "customer");
});

test("RoleConfigSchema accepts {release_scope: 'customer'}", () => {
  const res = RoleConfigSchema.safeParse({
    tier: "executor",
    model: "SONNET",
    mcps: [],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "modify",
    release_scope: "customer",
  });
  assert.equal(res.success, true);
});

test("RoleConfigSchema rejects release_scope=bogus", () => {
  const res = RoleConfigSchema.safeParse({
    tier: "executor",
    model: "SONNET",
    mcps: [],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "modify",
    release_scope: "bogus",
  });
  assert.equal(res.success, false);
});

test("only two roles in the current roster have release_scope set", () => {
  const scoped = Object.entries(ROLES_TABLE)
    .filter(([, v]) => v.release_scope !== undefined)
    .map(([k]) => k)
    .sort();
  assert.deepEqual(scoped, ["kotlin-spring-release-manager", "plugin-updater"]);
});
