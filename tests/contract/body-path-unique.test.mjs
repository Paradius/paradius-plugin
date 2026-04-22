import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";

test("exactly 1 role carries body_path (plugin-updater)", () => {
  const withBody = Object.entries(ROLES_TABLE)
    .filter(([, c]) => c.body_path)
    .map(([k]) => k)
    .sort();
  assert.deepEqual(withBody, ["plugin-implementer", "plugin-updater"]);
});
