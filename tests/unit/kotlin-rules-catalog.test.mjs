import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_DIR = resolve(__dirname, "../../assets/rules/kotlin");

const RULES = [
  "00-kotlin-best-practices.mdc",
  "01-kotlin-null-safety.mdc",
  "02-kotlin-types-and-collections.mdc",
  "03-kotlin-error-handling.mdc",
  "04-kotlin-coroutines-and-async.mdc",
  "05-kotlin-testing-idioms.mdc",
];

describe("kotlin/ canonical rule profile", () => {
  it("folder exists", () => {
    assert.ok(existsSync(RULES_DIR), "assets/rules/kotlin/ not found");
  });

  it("every rule file exists", () => {
    for (const r of RULES) {
      assert.ok(existsSync(resolve(RULES_DIR, r)), `missing ${r}`);
    }
  });

  it("every rule has YAML frontmatter with description + globs", () => {
    for (const r of RULES) {
      const content = readFileSync(resolve(RULES_DIR, r), "utf-8");
      assert.ok(content.startsWith("---\n"), `${r} must start with frontmatter fence`);
      const fenceEnd = content.indexOf("\n---\n", 4);
      assert.ok(fenceEnd > 0, `${r} must close the frontmatter with \\n---\\n`);
      const fm = content.slice(4, fenceEnd);
      assert.ok(/description:\s*"?[^"\n]+"?/.test(fm), `${r} frontmatter missing description`);
      assert.ok(/globs:\s*\[/.test(fm), `${r} frontmatter missing globs array`);
    }
  });

  it("floor (≥ 4) of language/null/coroutines/testing rules is met", () => {
    const required = [
      "01-kotlin-null-safety.mdc",
      "04-kotlin-coroutines-and-async.mdc",
      "05-kotlin-testing-idioms.mdc",
    ];
    for (const r of required) {
      assert.ok(existsSync(resolve(RULES_DIR, r)), `floor requires ${r}`);
    }
    assert.ok(
      existsSync(resolve(RULES_DIR, "00-kotlin-best-practices.mdc")),
      "floor requires a general language-style rule",
    );
  });
});
