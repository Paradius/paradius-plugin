import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_DIR = resolve(__dirname, "../../assets/rules/simpl-spring");

const RULES = [
  "00-simpl-spring-architecture.mdc",
  "01-simpl-spring-ports-and-adapters.mdc",
  "02-simpl-spring-messaging-conventions.mdc",
  "03-simpl-spring-redis-and-idempotency.mdc",
  "04-simpl-spring-delivery-outbox.mdc",
  "05-simpl-spring-architecture-tests.mdc",
];

describe("simpl-spring/ rule profile", () => {
  it("folder exists", () => {
    assert.ok(existsSync(RULES_DIR), "assets/rules/simpl-spring/ not found");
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

  it("floor ≥ 3 rules from requirements § 8", () => {
    assert.ok(RULES.length >= 3);
  });
});
