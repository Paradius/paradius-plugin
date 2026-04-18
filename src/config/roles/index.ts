import { ROLES_TABLE } from "./data.js";
import { type RoleConfig, RoleConfigSchema } from "./schema.js";

export { RoleConfigSchema, type RoleConfig } from "./schema.js";

/** Fail-fast zod validation at import time; any malformed role crashes the process. */
export const ROLES: Readonly<Record<string, RoleConfig>> = Object.freeze(
  Object.fromEntries(
    Object.entries(ROLES_TABLE).map(([name, config]) => [name, RoleConfigSchema.parse(config)]),
  ),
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
