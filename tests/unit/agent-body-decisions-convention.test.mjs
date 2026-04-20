import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const agentsDir = join(__dirname, "..", "..", "assets", "agents");

const roles = ["planner", "implementer", "spec-reviewer", "code-quality-reviewer", "verifier"];

describe("agent bodies — decisions convention", () => {
  for (const role of roles) {
    it(`${role}.md mentions decisions when present`, async () => {
      const p = join(agentsDir, `${role}.md`);
      try {
        await access(p);
      } catch {
        return;
      }
      const body = await readFile(p, "utf8");
      assert.match(body, /decisions/i, `${role}.md should mention decisions`);
    });
  }
});
