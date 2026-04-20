import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const hookEntry = resolve(pluginRoot, "dist/hooks/before-shell-mutator-deny.mjs");

test("malformed stdin makes mutator hook exit fail-closed (deny)", () => {
  const r = spawnSync("node", [hookEntry], {
    input: "not-json",
    encoding: "utf8",
  });
  assert.equal(r.status, 1, "must exit 1 on failure");
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.permission, "deny", "stdout must be deny, not {}");
});

test("valid 'git push' stdin still decides by policy", () => {
  const r = spawnSync("node", [hookEntry], {
    input: JSON.stringify({ command: "git push origin main", cwd: pluginRoot }),
    encoding: "utf8",
    env: { ...process.env, PARADIUS_SUBAGENT_SESSION: "0" },
  });
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  assert.ok(parsed.permission === "allow" || parsed.permission === "ask");
});
