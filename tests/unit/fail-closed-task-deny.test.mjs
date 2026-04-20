import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const hookEntry = resolve(pluginRoot, "dist/hooks/before-tool-task-deny.mjs");

test("malformed stdin makes task-deny hook exit fail-closed (deny)", () => {
  const r = spawnSync("node", [hookEntry], { input: "}{", encoding: "utf8" });
  assert.equal(r.status, 1);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.permission, "deny");
});

test("valid empty stdin still denies Task tool (that's the whole point of this hook)", () => {
  const r = spawnSync("node", [hookEntry], { input: "{}", encoding: "utf8" });
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.permission, "deny");
});
