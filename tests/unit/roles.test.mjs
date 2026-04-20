import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";
import {
  InvalidRoleError,
  ROLES,
  ROLE_NAMES,
  resolveRole,
} from "../../dist/config/roles/index.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CATALOG_DIR = resolve(__dirname, "../../assets/docs/paradius/design-patterns");
const INDEX_PATH = resolve(CATALOG_DIR, "_index.md");

describe("roles table", () => {
  it("contains the 23 expected roles (19 base + 4 kotlin-spring executors)", () => {
    assert.equal(ROLE_NAMES.length, 23, `expected 23 roles, got ${ROLE_NAMES.length}`);
    assert.ok(
      !ROLE_NAMES.includes("generalPurpose"),
      "generalPurpose was removed to force explicit role selection in v2",
    );
  });

  it("exposes the SIMPL architecture roles", () => {
    const mustHave = [
      "explore",
      "verifier",
      "code-reviewer",
      "implementer",
      "flutter-app-builder",
      "plugin-architect",
    ];
    for (const role of mustHave) {
      assert.ok(ROLE_NAMES.includes(role), `missing required role: ${role}`);
    }
  });

  it("resolveRole returns the full config for a known role", () => {
    const config = resolveRole("explore");
    assert.equal(config.model, "COMPOSER");
    assert.equal(config.tier, "executor");
    assert.equal(config.permission_policy, "strict-read-only");
    assert.deepEqual(config.rules, ["core"]);
  });

  it("resolveRole throws InvalidRoleError for unknown roles", () => {
    assert.throws(
      () => resolveRole("not-a-role"),
      (err) => {
        assert.ok(err instanceof InvalidRoleError, "expected InvalidRoleError");
        assert.equal(err.code, "INVALID_ROLE");
        return true;
      },
    );
  });

  it("ROLES object is frozen (source of truth is immutable)", () => {
    assert.ok(Object.isFrozen(ROLES));
  });

  it("every role has a tier", () => {
    for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
      assert.ok(
        cfg.tier === "coordinator" || cfg.tier === "executor",
        `${name} missing or invalid tier`,
      );
    }
  });

  it("every coordinator has paradius in mcps", () => {
    for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
      if (cfg.tier === "coordinator") {
        assert.ok(cfg.mcps.includes("paradius"), `${name} is coordinator without paradius mcp`);
      }
    }
  });

  it("roster has exactly 2 coordinators today", () => {
    const coords = Object.entries(ROLES_TABLE).filter(([, c]) => c.tier === "coordinator");
    assert.deepEqual(coords.map(([n]) => n).sort(), ["planner", "plugin-updater"]);
  });

  it("no role uses opus", () => {
    for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
      assert.ok(!/opus/i.test(String(cfg.model)), `${name} uses opus (forbidden)`);
    }
  });

  it("model roster is simplified", () => {
    const allowed = new Set(["SONNET", "COMPOSER", "SONNET_LIGHT"]);
    for (const [name, cfg] of Object.entries(ROLES_TABLE)) {
      assert.ok(allowed.has(cfg.model), `${name} uses non-allowed model ${cfg.model}`);
    }
  });
});

describe("kotlin-spring executor roles", () => {
  const EXPECTED = [
    "kotlin-spring-app-builder",
    "kotlin-spring-code-reviewer",
    "kotlin-spring-test-writer",
    "kotlin-spring-release-manager",
  ];

  it("all 4 roles exist", () => {
    for (const r of EXPECTED) {
      assert.ok(ROLES_TABLE[r], `missing role ${r}`);
    }
  });

  it("every role is executor tier", () => {
    for (const r of EXPECTED) {
      assert.equal(ROLES_TABLE[r].tier, "executor");
    }
  });

  it("app-builder is SONNET + sandbox disabled + modify intent + knowledge-docs pool", () => {
    const cfg = ROLES_TABLE["kotlin-spring-app-builder"];
    assert.equal(cfg.model, "SONNET");
    assert.equal(cfg.sandbox, "disabled");
    assert.equal(cfg.default_intent, "modify");
    assert.equal(cfg.max_dispatches_per_session, 20);
    assert.deepEqual(cfg.rules, ["core", "kotlin", "spring", "simpl-spring?"]);
    assert.ok(cfg.mcps.includes("context7"));
    assert.ok(!cfg.mcps.includes("dart"), "dart mcp must not appear on kotlin-spring roles");
    assert.equal(cfg.knowledge_docs, "assets/docs/paradius/kotlin-spring/*.md");
  });

  it("code-reviewer is COMPOSER + read-only + sandbox enabled", () => {
    const cfg = ROLES_TABLE["kotlin-spring-code-reviewer"];
    assert.equal(cfg.model, "COMPOSER");
    assert.equal(cfg.permission_policy, "strict-read-only");
    assert.equal(cfg.sandbox, "enabled");
    assert.equal(cfg.default_intent, "read");
    assert.deepEqual(cfg.mcps, []);
    assert.deepEqual(cfg.rules, ["core", "kotlin", "spring", "simpl-spring?"]);
  });

  it("test-writer allows spring? optional for pure kotlin libs", () => {
    const cfg = ROLES_TABLE["kotlin-spring-test-writer"];
    assert.equal(cfg.model, "SONNET");
    assert.deepEqual(cfg.rules, ["core", "kotlin", "spring?", "simpl-spring?"]);
    assert.deepEqual(cfg.mcps, ["context7?"]);
    assert.equal(cfg.default_intent, "modify");
  });

  it("release-manager uses same rule set as builder but no max_dispatches cap", () => {
    const cfg = ROLES_TABLE["kotlin-spring-release-manager"];
    assert.equal(cfg.model, "SONNET");
    assert.deepEqual(cfg.rules, ["core", "kotlin", "spring", "simpl-spring?"]);
    assert.deepEqual(cfg.mcps, ["context7?"]);
    assert.equal(cfg.sandbox, "disabled");
    assert.equal(cfg.default_intent, "modify");
  });

  it("no kotlin-spring role uses the dart or figma mcp", () => {
    for (const r of EXPECTED) {
      const cfg = ROLES_TABLE[r];
      assert.ok(!cfg.mcps.some((m) => m.startsWith("dart")), `${r} must not use dart mcp`);
      assert.ok(!cfg.mcps.some((m) => m.startsWith("figma")), `${r} must not use figma mcp`);
    }
  });
});

describe("outlier role", () => {
  it("outlier exists with correct tier + model", () => {
    const cfg = ROLES_TABLE.outlier;
    assert.ok(cfg, "outlier role missing from ROLES_TABLE");
    assert.equal(cfg.tier, "executor");
    assert.equal(cfg.model, "SONNET");
  });

  it("outlier has context7 in mcps", () => {
    assert.ok(ROLES_TABLE.outlier.mcps.includes("context7"));
  });

  it("outlier has strict-read-only permission policy", () => {
    assert.equal(ROLES_TABLE.outlier.permission_policy, "strict-read-only");
  });

  it("outlier knowledge_docs points to design-patterns catalog", () => {
    assert.equal(ROLES_TABLE.outlier.knowledge_docs, "assets/docs/paradius/design-patterns/*.md");
  });
});

describe("design-patterns catalog (split)", () => {
  const SLUGS = [
    "factory-method",
    "abstract-factory",
    "builder",
    "prototype",
    "singleton",
    "adapter",
    "bridge",
    "composite",
    "decorator",
    "facade",
    "flyweight",
    "proxy",
    "chain-of-responsibility",
    "command",
    "iterator",
    "mediator",
    "memento",
    "observer",
    "state",
    "strategy",
    "template-method",
    "visitor",
  ];

  it("catalog directory exists", () => {
    assert.ok(existsSync(CATALOG_DIR), "assets/docs/paradius/design-patterns/ not found");
  });

  it("_index.md exists and references all 22 pattern files", () => {
    assert.ok(existsSync(INDEX_PATH), "_index.md not found");
    const content = readFileSync(INDEX_PATH, "utf-8");
    for (const slug of SLUGS) {
      assert.ok(content.includes(`./${slug}.md`), `_index.md missing link to ${slug}.md`);
    }
  });

  it("all 22 per-pattern files exist", () => {
    for (const slug of SLUGS) {
      const path = resolve(CATALOG_DIR, `${slug}.md`);
      assert.ok(existsSync(path), `missing pattern file: ${slug}.md`);
    }
  });

  it("monolithic design-patterns.md no longer exists", () => {
    const mono = resolve(__dirname, "../../assets/docs/paradius/design-patterns.md");
    assert.equal(existsSync(mono), false, "monolithic design-patterns.md should have been removed");
  });

  it("each pattern file has the 7 required sections and the canonical source URL", () => {
    const required = [
      "^## Intent$",
      "^## Problem$",
      "^## Solution$",
      "^## Applicability$",
      "^## Pros$",
      "^## Cons$",
      "^## Relations$",
    ];
    for (const slug of SLUGS) {
      const path = resolve(CATALOG_DIR, `${slug}.md`);
      const content = readFileSync(path, "utf-8");
      for (const section of required) {
        const re = new RegExp(section, "m");
        assert.ok(re.test(content), `${slug}.md missing section matching ${section}`);
      }
      assert.ok(
        content.includes(`https://refactoring.guru/design-patterns/${slug}`),
        `${slug}.md missing canonical source URL`,
      );
    }
  });
});
