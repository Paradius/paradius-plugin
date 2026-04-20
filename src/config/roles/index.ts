import { ROLES_TABLE } from "./data.js";
import { type RoleConfig, RoleConfigSchema } from "./schema.js";

export { RoleConfigSchema, type RoleConfig } from "./schema.js";
export { ROLES_TABLE } from "./data.js";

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
  constructor(role: string) {
    super(`Unknown role "${role}". Available roles: ${ROLE_NAMES.join(", ")}.`);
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
