import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_DIR = resolve(__dirname, "../../assets/rules/kotlin-simpl");

const RULES = [
  "00-kotlin-simpl-idioms.mdc",
  "01-kotlin-simpl-null-safety.mdc",
  "02-kotlin-simpl-scope-functions.mdc",
  "03-kotlin-simpl-detekt-policy.mdc",
];

describe("kotlin-simpl/ observational rule profile", () => {
  it("folder exists", () => {
    assert.ok(existsSync(RULES_DIR), "assets/rules/kotlin-simpl/ not found");
  });

  it("every rule file exists", () => {
    for (const r of RULES) {
      assert.ok(existsSync(resolve(RULES_DIR, r)), `missing ${r}`);
    }
  });

  it("every rule has frontmatter + description + globs", () => {
    for (const r of RULES) {
      const content = readFileSync(resolve(RULES_DIR, r), "utf-8");
      assert.ok(content.startsWith("---\n"));
      assert.ok(content.indexOf("\n---\n", 4) > 0);
      assert.ok(/description:/.test(content));
      assert.ok(/globs:\s*\[/.test(content));
    }
  });
});
