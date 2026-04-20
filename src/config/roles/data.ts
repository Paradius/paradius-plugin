import type { RoleConfig } from "./schema.js";

/**
 * Source of truth for role configurations. Pure data; no runtime behavior.
 * Validated against {@link RoleConfig} at import time by {@link ./index.ts}.
 * Edit here to change capabilities, models, or add new roles.
 *
 * Reviewer variants (`flutter-code-reviewer`, `objective-reviewer`, `kotlin-spring-code-reviewer`)
 * are merged into `code-reviewer` at dispatch time — see {@link ./resolver.ts}.
 */
export const ROLES_TABLE: Record<string, RoleConfig> = {
  explore: {
    tier: "executor",
    model: "COMPOSER",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  verifier: {
    tier: "executor",
    model: "COMPOSER",
    mcps: [],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "standard",
  },
  "code-reviewer": {
    tier: "executor",
    model: "COMPOSER",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  "docs-researcher": {
    tier: "executor",
    model: "COMPOSER",
    mcps: ["context7"],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },

  "analogy-builder": {
    tier: "executor",
    model: "COMPOSER",
    mcps: [],
    sandbox: "enabled",
    rules: [],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  "structured-explainer": {
    tier: "executor",
    model: "COMPOSER",
    mcps: [],
    sandbox: "enabled",
    rules: [],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },

  "perspective-architect": {
    tier: "executor",
    model: "SONNET",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "ambiguous",
  },
  implementer: {
    tier: "executor",
    model: "SONNET",
    mcps: ["dart?", "figma?"],
    sandbox: "disabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "modify",
  },
  enforcer: {
    tier: "executor",
    model: "SONNET",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "ambiguous",
  },
  "adversarial-attacker": {
    tier: "executor",
    model: "SONNET",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "read",
  },

  "flutter-app-builder": {
    tier: "executor",
    model: "SONNET",
    mcps: ["dart", "figma?"],
    sandbox: "disabled",
    rules: ["core", "flutter", "simpl?"],
    default_intent: "modify",
  },
  "flutter-test-writer": {
    tier: "executor",
    model: "SONNET",
    mcps: ["dart"],
    sandbox: "disabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "modify",
  },
  "flutter-mobile-release-manager": {
    tier: "executor",
    model: "SONNET",
    mcps: ["dart"],
    sandbox: "disabled",
    rules: ["core", "flutter"],
    default_intent: "modify",
  },

  "kotlin-spring-app-builder": {
    tier: "executor",
    model: "SONNET",
    mcps: ["context7"],
    sandbox: "disabled",
    rules: ["core", "kotlin", "spring", "simpl-spring?"],
    default_intent: "modify",
    knowledge_docs: "assets/docs/paradius/kotlin-spring/*.md",
  },
  "kotlin-spring-test-writer": {
    tier: "executor",
    model: "SONNET",
    mcps: ["context7?"],
    sandbox: "disabled",
    rules: ["core", "kotlin", "spring?", "simpl-spring?"],
    default_intent: "modify",
    knowledge_docs: "assets/docs/paradius/kotlin-spring/testing-conventions.md",
  },
  "kotlin-spring-release-manager": {
    tier: "executor",
    model: "SONNET",
    mcps: ["context7?"],
    sandbox: "disabled",
    rules: ["core", "kotlin", "spring", "simpl-spring?"],
    default_intent: "modify",
    knowledge_docs: "assets/docs/paradius/kotlin-spring/release-and-versioning.md",
    release_scope: "customer",
  },

  "plugin-architect": {
    tier: "executor",
    model: "SONNET",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "ambiguous",
  },

  // --- Tier "coordinator" (sonnet, re-dispatcha) ---
  planner: {
    tier: "coordinator",
    model: "SONNET",
    mcps: ["paradius"],
    sandbox: "enabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "ambiguous",
    max_dispatches_per_session: 10,
  },
  "plugin-updater": {
    tier: "coordinator",
    model: "SONNET",
    mcps: ["paradius", "context7"],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "modify",
    max_dispatches_per_session: 15,
    body_path: "assets/agents/plugin-updater.md",
    knowledge_docs: "assets/docs/internals/*",
    git_scope: "full",
    dev_repo_only: true,
    release_scope: "dev",
  },
};
