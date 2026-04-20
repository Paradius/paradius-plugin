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
  tier: z.enum(["coordinator", "executor"]),
  model: ModelSchema,
  /**
   * **Declarative contract, not runtime enforcement.** Lists the MCP servers
   * this role expects to be available in the workspace where the subagent
   * runs. The dispatcher does not inject MCPs into the child `agent --print`
   * process — MCPs are resolved from the workspace's own `.cursor/mcp.json`.
   * Listing an MCP here documents intent and lets invariants (e.g.
   * "coordinators must have paradius") be verified at load time in
   * `src/config/roles/index.ts`. If the workspace does not provide a
   * declared MCP at runtime, the subagent simply runs without it.
   */
  mcps: z.array(z.string()),
  sandbox: z.enum(["enabled", "disabled"]),
  rules: z.array(RuleTokenSchema),
  default_intent: z.enum(["read", "modify", "ambiguous"]),
  max_dispatches_per_session: z.number().positive().optional(),
  timeout_ms: z.number().positive().optional(),
  permission_policy: z.enum(["strict-read-only", "standard", "permissive"]).optional(),
  /** Coordinator body markdown path (relative to plugin root). */
  body_path: z.string().optional(),
  /** Glob or path hint for knowledge docs (documentation; loaders may ignore). */
  knowledge_docs: z.string().optional(),
  /** Declared for hook policy (e.g. handoff 04). */
  git_scope: z.enum(["none", "full"]).optional(),
  /** When true, git mutators are scoped to $PARADIUS_DEV_REPO only. */
  dev_repo_only: z.boolean().optional(),
});

export type RoleConfig = z.infer<typeof RoleConfigSchema>;
