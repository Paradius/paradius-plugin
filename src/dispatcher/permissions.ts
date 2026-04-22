import type { RoleConfig } from "../config/roles/schema.js";

export type ACPModeId = "agent" | "plan" | "ask";
export interface Enforcement {
  modeId: ACPModeId;
  readonly: boolean;
}

const MODE_BY_POLICY: Record<NonNullable<RoleConfig["permission_policy"]>, Enforcement> = {
  // `strict-read-only` maps to Cursor plan mode (not ask). Plan mode still
  // blocks file writes via `readonly: true`, but allows read-only shell
  // (git show, rg, ls, git log) which read/explore/review roles genuinely need.
  // Ask mode crippled git introspection inside subagents.
  "strict-read-only": { modeId: "plan", readonly: true },
  standard: { modeId: "plan", readonly: true },
  permissive: { modeId: "agent", readonly: false },
};

const DEFAULT_ENFORCEMENT: Enforcement = { modeId: "agent", readonly: false };

// `shell` is intentionally excluded: the `before-shell-mutator-deny` hook
// already classifies shell commands (safe vs mutator-local/remote/catastrophic)
// per-role via `shell-mutator-policy`. The event-stream cancel here was a
// second layer that killed ALL shell, including read-only ones like
// `git show`, even when the hook would have allowed them. Let the hook decide.
export const EDIT_KINDS = new Set<string>(["edit", "write", "create"]);

export function resolveEnforcement(role: RoleConfig): Enforcement {
  if (!role.permission_policy) return DEFAULT_ENFORCEMENT;
  return MODE_BY_POLICY[role.permission_policy];
}
