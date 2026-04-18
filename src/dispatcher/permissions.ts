import type { RoleConfig } from "../config/roles/schema.js";

export type ACPModeId = "agent" | "plan" | "ask";
export interface Enforcement {
  modeId: ACPModeId;
  readonly: boolean;
}

const MODE_BY_POLICY: Record<NonNullable<RoleConfig["permission_policy"]>, Enforcement> = {
  "strict-read-only": { modeId: "ask", readonly: true },
  standard: { modeId: "plan", readonly: true },
  permissive: { modeId: "agent", readonly: false },
};

const DEFAULT_ENFORCEMENT: Enforcement = { modeId: "agent", readonly: false };

export const EDIT_KINDS = new Set<string>(["edit", "write", "create", "shell"]);

export function resolveEnforcement(role: RoleConfig): Enforcement {
  if (!role.permission_policy) return DEFAULT_ENFORCEMENT;
  return MODE_BY_POLICY[role.permission_policy];
}
