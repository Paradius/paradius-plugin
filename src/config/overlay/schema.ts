import { z } from "zod";

/**
 * User-authored overlay for model and role defaults.
 *
 * Every field is optional: callers merge multiple layers (user > workspace >
 * env vars > built-in defaults) and missing fields fall through.
 *
 * - `models.<ALIAS>`: re-binds a symbolic alias (e.g. `SONNET`) to a different
 *   concrete cursor-agent slug (e.g. `composer-2`). Useful when the default
 *   tier is unavailable (rate-limit, paywall) and the user wants every role
 *   that references that alias to pivot without editing plugin source.
 * - `roles.<name>.model`: overrides the alias used by a single role. Accepts
 *   either a known alias or a literal slug (escape hatch for one-offs).
 *
 * The schema intentionally exposes a narrow surface (models + roles.model).
 * Security-sensitive role fields (permission_policy, mcps, sandbox) are NOT
 * overridable to prevent config files from weakening the plugin's guarantees.
 */
export const OverlayFileSchema = z.object({
  models: z.record(z.string().min(1), z.string().min(1)).optional(),
  roles: z
    .record(
      z.string().min(1),
      z.object({
        model: z.string().min(1).optional(),
      }),
    )
    .optional(),
});

export type OverlayFile = z.infer<typeof OverlayFileSchema>;

/** Result of merging all overlay layers; `models` and `roles` are always defined. */
export interface ResolvedOverlay {
  /** Alias -> concrete slug. Empty when no overrides apply. */
  models: Record<string, string>;
  /** Role name -> role-level overrides. Empty when no overrides apply. */
  roles: Record<string, { model?: string }>;
}
