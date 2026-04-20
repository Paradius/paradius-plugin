import { detectCapabilities } from "../workspace/capabilities.js";
import { resolveProfile } from "../workspace/profiles.js";
import { ROLES_TABLE } from "./data.js";
import {
  type ReviewerPackId,
  canonicalDispatchRole,
  removedRoleReason,
  resolveRoleConfig,
  reviewerPackFromContext,
} from "./resolver.js";
import { type RoleConfig, RoleConfigSchema } from "./schema.js";

export { RoleConfigSchema, type RoleConfig } from "./schema.js";
export { ROLES_TABLE } from "./data.js";
export {
  type ReviewerPackId,
  canonicalDispatchRole,
  removedRoleReason,
  resolveRoleConfig,
  reviewerPackFromContext,
} from "./resolver.js";

function assertCoordinatorParadiusInvariant(entries: [string, RoleConfig][]): void {
  for (const [name, cfg] of entries) {
    if (cfg.tier === "coordinator" && !cfg.mcps.includes("paradius")) {
      throw new Error(
        `paradius: coordinator role "${name}" must list "paradius" in mcps (nested dispatch).`,
      );
    }
  }
}

/** Fail-fast zod validation at import time; any malformed role crashes the process. */
const parsedEntries = Object.entries(ROLES_TABLE).map(([name, config]) => [
  name,
  RoleConfigSchema.parse(config),
]) as [string, RoleConfig][];

assertCoordinatorParadiusInvariant(parsedEntries);

export const ROLES: Readonly<Record<string, RoleConfig>> = Object.freeze(
  Object.fromEntries(parsedEntries),
);

export const ROLE_NAMES = Object.freeze(Object.keys(ROLES));

export class InvalidRoleError extends Error {
  readonly code = "INVALID_ROLE" as const;
  constructor(role: string, detail?: string) {
    super(detail ?? `Unknown role "${role}". Available roles: ${ROLE_NAMES.join(", ")}.`);
    this.name = "InvalidRoleError";
  }
}

export function resolveRole(name: string): RoleConfig {
  const role = ROLES[name];
  if (!role) {
    throw new InvalidRoleError(name);
  }
  return role;
}

/** Same as {@link resolveRoleConfig} but throws {@link InvalidRoleError} instead of returning null. */
export function resolveDispatchRoleConfig(requestedName: string, pack: ReviewerPackId): RoleConfig {
  const cfg = resolveRoleConfig(requestedName, pack);
  if (cfg === null) {
    const reason = removedRoleReason(requestedName);
    throw new InvalidRoleError(requestedName, reason);
  }
  return cfg;
}

/**
 * Resolves role config using live workspace profile + capability detection (used by hooks).
 */
export async function resolveDispatchRoleConfigForCwd(
  requestedName: string,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<RoleConfig> {
  const pr = await resolveProfile({}, cwd, env);
  const caps = await detectCapabilities(cwd);
  const pack = reviewerPackFromContext(pr.profile, caps);
  return resolveDispatchRoleConfig(requestedName, pack);
}
