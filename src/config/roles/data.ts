import type { RoleConfig } from "./schema.js";

/**
 * Source of truth for role configurations. Pure data; no runtime behavior.
 * Validated against {@link RoleConfig} at import time by {@link ./roles.ts}.
 * Edit here to change capabilities, models, or add new roles.
 */
export const ROLES_TABLE: Record<string, RoleConfig> = {
  // --- Tier "workers baratos" (composer-2-fast) ---
  explore: {
    model: "COMPOSER_FAST",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  verifier: {
    model: "COMPOSER_FAST",
    mcps: [],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "standard",
  },
  "code-reviewer": {
    model: "COMPOSER_FAST",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  "objective-reviewer": {
    model: "COMPOSER_FAST",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter?"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  "docs-researcher": {
    model: "COMPOSER_FAST",
    mcps: ["context7"],
    sandbox: "disabled",
    rules: ["core"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },

  // --- Tier "mini-workers" (gpt-5-mini) ---
  "analogy-builder": {
    model: "GPT_MINI",
    mcps: [],
    sandbox: "enabled",
    rules: [],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  "structured-explainer": {
    model: "GPT_MINI",
    mcps: [],
    sandbox: "enabled",
    rules: [],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },

  // --- Tier "thinkers balanced" (claude-4-sonnet) ---
  "perspective-architect": {
    model: "SONNET_MEDIUM",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "ambiguous",
    max_dispatches_per_session: 20,
  },
  implementer: {
    model: "SONNET_MEDIUM",
    mcps: ["dart?", "figma?"],
    sandbox: "disabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "modify",
    max_dispatches_per_session: 20,
  },
  enforcer: {
    model: "SONNET_MEDIUM",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter?", "simpl?"],
    default_intent: "ambiguous",
  },
  "adversarial-attacker": {
    model: "SONNET_MEDIUM",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "read",
  },

  // --- Flutter-specific ---
  "flutter-app-builder": {
    model: "SONNET_MEDIUM",
    mcps: ["dart", "figma?"],
    sandbox: "disabled",
    rules: ["core", "flutter", "simpl?"],
    default_intent: "modify",
    max_dispatches_per_session: 20,
  },
  "flutter-code-reviewer": {
    model: "SONNET_MEDIUM",
    mcps: [],
    sandbox: "enabled",
    rules: ["core", "flutter", "simpl?"],
    default_intent: "read",
    permission_policy: "strict-read-only",
  },
  "flutter-test-writer": {
    model: "SONNET_MEDIUM",
    mcps: ["dart"],
    sandbox: "disabled",
    rules: ["core", "flutter", "simpl?"],
    default_intent: "modify",
  },
  "flutter-mobile-release-manager": {
    model: "SONNET_MEDIUM",
    mcps: ["dart"],
    sandbox: "disabled",
    rules: ["core", "flutter"],
    default_intent: "modify",
  },

  // --- Meta ---
  "plugin-architect": {
    model: "SONNET_MEDIUM",
    mcps: [],
    sandbox: "enabled",
    rules: ["core"],
    default_intent: "ambiguous",
  },
};
