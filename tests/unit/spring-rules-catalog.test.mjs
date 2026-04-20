import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_DIR = resolve(__dirname, "../../assets/rules/spring");

const RULES = [
  "00-spring-boot-baseline.mdc",
  "01-spring-ioc-and-config.mdc",
  "02-spring-boot-autoconfig-skeleton.mdc",
  "03-spring-data-and-redis.mdc",
  "04-spring-security-and-webhooks.mdc",
  "05-spring-mvc-not-webflux.mdc",
  "06-spring-integration-messaging.mdc",
  "07-spring-actuator-and-observability.mdc",
];

describe("spring/ rule profile", () => {
  it("folder exists", () => {
    assert.ok(existsSync(RULES_DIR), "assets/rules/spring/ not found");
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

  it("floor (≥ 6 rules) from requirements § 8 is met", () => {
    assert.ok(RULES.length >= 6, "requirements § 8 floor: at least 6 spring rules");
    const mandatory = [
      "01-spring-ioc-and-config.mdc",
      "03-spring-data-and-redis.mdc",
      "04-spring-security-and-webhooks.mdc",
      "05-spring-mvc-not-webflux.mdc",
      "06-spring-integration-messaging.mdc",
    ];
    for (const r of mandatory) {
      assert.ok(existsSync(resolve(RULES_DIR, r)), `mandatory ${r} missing`);
    }
  });
});
