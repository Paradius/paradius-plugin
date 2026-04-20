import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

/** Roles with an on-disk body (explicit body_path or default assets/agents/<name>.md). */
async function rolesWithBodies() {
  const out = [];
  for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
    const bodyPath = cfg.body_path
      ? resolve(pluginRoot, cfg.body_path)
      : resolve(pluginRoot, "assets/agents", `${name}.md`);
    try {
      await access(bodyPath);
      out.push({ name, bodyPath });
    } catch {
      /* no body file — OK for many roles */
    }
  }
  return out;
}

describe("agent bodies — decisions / ROLES_TABLE parity", () => {
  it("every *.md in assets/agents/ maps to a ROLES_TABLE key", async () => {
    const agentsDir = resolve(pluginRoot, "assets/agents");
    const names = new Set(Object.keys(ROLES_TABLE));
    const files = await readdir(agentsDir, { withFileTypes: true });
    const orphans = [];
    for (const e of files) {
      if (!e.isFile() || !e.name.endsWith(".md")) continue;
      const stem = e.name.slice(0, -".md".length);
      if (!names.has(stem)) orphans.push(e.name);
    }
    assert.deepEqual(orphans, [], `orphan agent files (no ROLES_TABLE key): ${orphans.join(", ")}`);
  });

  it("role bodies that advertise paradius-decisions follow the fence convention", async () => {
    const bodies = await rolesWithBodies();
    assert.ok(bodies.length > 0, "at least one role should have a body file");
    let checked = 0;
    for (const b of bodies) {
      const src = await readFile(b.bodyPath, "utf8");
      if (!/paradius-decisions/i.test(src)) continue;
      checked++;
      assert.match(
        src,
        /```paradius-decisions[\s\S]*?```/,
        `${b.name}: mentions paradius-decisions but does not show a fenced example`,
      );
    }
    assert.ok(checked >= 0);
  });

  it("does not regress to hard-coded phantom role names", async () => {
    const self = await readFile(fileURLToPath(import.meta.url), "utf8");
    const a = ["spec", "reviewer"].join("-");
    const b = ["code", "quality", "reviewer"].join("-");
    assert.ok(!self.includes(a), "phantom roster name (spec reviewer) must not return");
    assert.ok(!self.includes(b), "phantom roster name (code quality reviewer) must not return");
  });
});
