import assert from "node:assert/strict";
import { test } from "node:test";
import { extractRoles } from "../../../scripts/lib/gen-overview/extract-roles.mjs";

test("extractRoles reads canonical table from dist/config/roles", async () => {
  const data = await extractRoles();
  assert.ok(data.totalCount >= 18, "expected at least 18 roles");
  assert.equal(
    data.coordinatorCount + data.executorCount,
    data.totalCount,
    "tier counts must sum to total",
  );
  assert.equal(data.coordinatorCount, 2, "exactly 2 coordinators");
});

test("extractRoles exposes per-role entry", async () => {
  const data = await extractRoles();
  const planner = data.entries.find((r) => r.name === "planner");
  assert.ok(planner);
  assert.equal(planner.tier, "coordinator");
  assert.equal(planner.model, "SONNET");
});

test("extractRoles groups by profile-relevant rule prefix", async () => {
  const data = await extractRoles();
  const byGroup = data.groups;
  assert.ok(byGroup.flutter.length >= 2, "flutter roles present");
  assert.ok(
    byGroup["kotlin-spring"].length >= 2,
    "kotlin-spring app-builder + test-writer (release-manager retired)",
  );
  assert.ok(byGroup.core.length >= 5, "core roles (no domain prefix)");
});

test("extractRoles is deterministic: same output across two calls", async () => {
  const a = await extractRoles();
  const b = await extractRoles();
  assert.deepEqual(a, b);
});
