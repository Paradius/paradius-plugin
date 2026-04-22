import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";

/**
 * Enforces that every entry in ROLES_TABLE has a matching `agents/<role>.md`
 * on disk. Motivated by a real live-chat regression: a role resolved
 * successfully via config but `readFile(agents/<role>.md)` failed at
 * dispatch time and the MCP returned "missing agent md".
 *
 * src/dispatcher/session.ts unconditionally reads `agents/${canonicalRole}.md`
 * (it does NOT honor `body_path`), so the bijection is: role key → MD file.
 */
const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const agentsDir = join(pluginRoot, "agents");

test("every ROLES_TABLE role has a matching agents/<role>.md on disk", async () => {
  const missing = [];
  for (const role of Object.keys(ROLES_TABLE)) {
    const expected = join(agentsDir, `${role}.md`);
    try {
      await access(expected);
    } catch {
      missing.push(role);
    }
  }
  if (missing.length > 0) {
    assert.fail(
      `ROLES_TABLE lists roles with no agents/<role>.md: ${missing.join(", ")}. Create the missing markdown files or remove the role entries — otherwise paradius_dispatch will fail at runtime with "missing agent md".`,
    );
  }
});
