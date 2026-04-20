import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = resolve(__dirname, "../../assets/docs/paradius/kotlin-spring");
const INDEX_PATH = resolve(DOCS_DIR, "_index.md");

const FILES = [
  "OVERVIEW.md",
  "kafka-conventions.md",
  "mqtt-conventions.md",
  "redis-conventions.md",
  "delivery-outbox.md",
  "hexagonal-pattern.md",
  "testing-conventions.md",
  "release-and-versioning.md",
  "spring-mvc-not-webflux.md",
  "webhook-security.md",
];

describe("kotlin-spring knowledge-docs catalog", () => {
  it("catalog directory exists", () => {
    assert.ok(existsSync(DOCS_DIR), "assets/docs/paradius/kotlin-spring/ not found");
  });

  it("_index.md exists and links to every child", () => {
    assert.ok(existsSync(INDEX_PATH), "_index.md not found");
    const content = readFileSync(INDEX_PATH, "utf-8");
    for (const file of FILES) {
      assert.ok(content.includes(`./${file}`), `_index.md missing link to ${file}`);
    }
  });

  it("every child file exists", () => {
    for (const file of FILES) {
      assert.ok(existsSync(resolve(DOCS_DIR, file)), `missing ${file}`);
    }
  });

  it("every child file anchors at least one synthesis form citation", () => {
    const formPattern = /form\s*0?\d+|forms?\s+\d+/i;
    for (const file of FILES) {
      const content = readFileSync(resolve(DOCS_DIR, file), "utf-8");
      assert.ok(
        formPattern.test(content),
        `${file} must reference at least one source form from 99-synthesis.md`,
      );
    }
  });
});
