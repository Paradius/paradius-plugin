import { z } from "zod";
import { ModelSchema } from "../workspace/models.js";
import { RuleTokenSchema } from "../workspace/rule-tokens.js";

/**
 * Schema for a single role configuration. The table itself lives in
 * {@link ./roles-data.ts}; runtime validation + accessors live in
 * {@link ./roles.ts}. Split so each file has one responsibility
 * (schema vs data vs API).
 */
export const RoleConfigSchema = z.object({
  model: ModelSchema,
  mcps: z.array(z.string()),
  sandbox: z.enum(["enabled", "disabled"]),
  rules: z.array(RuleTokenSchema),
  default_intent: z.enum(["read", "modify", "ambiguous"]),
  max_dispatches_per_session: z.number().positive().optional(),
  timeout_ms: z.number().positive().optional(),
  permission_policy: z.enum(["strict-read-only", "standard", "permissive"]).optional(),
});

export type RoleConfig = z.infer<typeof RoleConfigSchema>;
