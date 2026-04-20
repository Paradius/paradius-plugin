import type { CapabilityFlags } from "../workspace/capabilities.js";
import type { ProfileName } from "../workspace/profiles.js";
import { ROLES_TABLE } from "./data.js";
import { type RoleConfig, RoleConfigSchema } from "./schema.js";

export const REMOVED_ROLES: Readonly<Record<string, string>> = Object.freeze({
  outlier:
    "Use skill 'outlier-brainstorm' (assets/skills/outlier-brainstorm/) instead of dispatching this role.",
});

/** Rule packs merged into `code-reviewer` (never duplicated by loadRules elsewhere). */
export type ReviewerPackId = "core" | "flutter" | "kotlin-spring" | "simpl";

const PROFILE_RULE_PACKS: Readonly<Record<ReviewerPackId, readonly string[]>> = Object.freeze({
  core: [],
  flutter: ["flutter"],
  "kotlin-spring": ["kotlin", "spring", "simpl-spring"],
  simpl: ["simpl"],
});

export function canonicalDispatchRole(requestedName: string): string {
  return requestedName;
}

/**
 * Derives which reviewer pack applies from workspace profile + capability flags.
 * Kotlin+Spring monorepos win over Flutter-only when both match.
 */
export function reviewerPackFromContext(
  profile: ProfileName,
  caps: CapabilityFlags,
): ReviewerPackId {
  if (caps.kotlin && caps.spring) return "kotlin-spring";
  if (caps.flutter) return "flutter";
  if (profile === "simpl") return "simpl";
  return "core";
}

export function removedRoleReason(name: string): string | undefined {
  return REMOVED_ROLES[name];
}

/**
 * Resolves the effective {@link RoleConfig} for a dispatch, including parametric
 * `code-reviewer` rule merging.
 */
export function resolveRoleConfig(requestedName: string, pack: ReviewerPackId): RoleConfig | null {
  if (requestedName in REMOVED_ROLES) return null;
  const canonical = requestedName;
  const base = ROLES_TABLE[canonical];
  if (!base) return null;
  const effectivePack = pack;
  if (canonical !== "code-reviewer") {
    return RoleConfigSchema.parse({ ...base });
  }
  const extra = PROFILE_RULE_PACKS[effectivePack] ?? [];
  const mergedRules = [...new Set(["core", ...extra])];
  let knowledge_docs = base.knowledge_docs;
  if (effectivePack === "kotlin-spring") {
    knowledge_docs = "assets/docs/paradius/kotlin-spring/*.md";
  }
  return RoleConfigSchema.parse({
    ...base,
    rules: mergedRules,
    knowledge_docs,
  });
}
