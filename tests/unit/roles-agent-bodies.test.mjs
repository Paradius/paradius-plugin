import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLE_NAMES } from "../../dist/config/roles/index.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const AGENTS_DIR = resolve(__dirname, "..", "..", "assets", "agents");

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe("role/agent-body invariant", () => {
  it("every role in ROLES_TABLE has a corresponding assets/agents/<role>.md file", async () => {
    const missing = [];
    for (const role of ROLE_NAMES) {
      const p = join(AGENTS_DIR, `${role}.md`);
      const exists = await fileExists(p);
      if (!exists) missing.push(role);
    }
    assert.deepEqual(
      missing,
      [],
      `Roles declared in data.ts without an agent body .md: ${missing.join(", ")}`,
    );
  });
});
