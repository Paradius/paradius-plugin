import { z } from "zod";
import { PROFILES } from "../config/workspace/profiles.js";

// Dispatch surface types (plugin I/O).

/** Object shape for MCP/dispatch input (parity tests use `.shape`). */
export const DispatchInputObjectSchema = z.object({
  role: z.string().min(1),
  task: z.string().min(1),
  context: z.array(z.string()).optional(),
  profile: z.enum(PROFILES).optional(),
  timeout_ms: z.number().positive().optional(),
  subtask_id: z.string().min(1).optional(),
  decisions: z.array(z.string().max(1024)).max(50).optional(),
  /**
   * Override the role's declared model. Accepts either a symbolic alias
   * (`"FALLBACK"`, `"COMPOSER"`) or a literal cursor-agent slug
   * (`"composer-2"`). Resolved through the config overlay so users can
   * rebind aliases without editing plugin source. Main use case: after a
   * `CLI_RATE_LIMITED` failure, the agent re-dispatches with
   * `model_override: "FALLBACK"` once the user consents.
   */
  model_override: z.string().min(1).optional(),
  updater: z
    .object({
      changeLines: z.array(z.string().max(200)).max(20).optional(),
    })
    .optional(),
  /**
   * Optional absolute path to a submodule inside the workspace where the
   * subagent should execute (e.g. `/path/to/monorepo/flo`). When provided:
   * - capability detection runs against this directory (so `flutter` is true
   *   for a submodule with its own `pubspec.yaml` even if the workspace root
   *   has none);
   * - cursor-agent is spawned with this as its cwd AND `--workspace`, scoping
   *   the run to the submodule;
   * - must resolve to an existing directory strictly under the workspace root
   *   (`..` escapes are rejected by the dispatcher, not by zod).
   * Session dir, breadcrumbs, and budget files remain at workspace root.
   */
  subproject_cwd: z.string().min(1).optional(),
  /**
   * Short attestation that routing was produced by the `orchestrator` skill
   * before this dispatch. Required by the `before-mcp-dispatch` hook for
   * executor-tier modify dispatches. Recommended values:
   * - `"orchestrator:<one-line-plan-summary>"` — normal route.
   * - `"fast-exit:<reason>"` — orchestrator's `trivial-well-specified` route.
   * - `"bypass:<reason>"` — escape hatch (logged as a warning).
   * Read-only dispatches and coordinator-tier dispatches do not require it.
   */
  routing_ack: z.string().min(1).max(500).optional(),
});

/**
 * Some MCP/tool runtimes surface `subtaskId` even when the wire payload used `subtask_id`.
 * Normalize to a single `subtask_id` before Zod (canonical MCP field is snake_case).
 */
export function normalizeMcpDispatchInput(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o = raw as Record<string, unknown>;
  const hasCamelKey =
    "subtaskId" in o || "subprojectCwd" in o || "routingAck" in o || "modelOverride" in o;
  if (!hasCamelKey) return raw;
  const next: Record<string, unknown> = { ...o };
  if (next.subtask_id === undefined && typeof next.subtaskId === "string") {
    next.subtask_id = next.subtaskId;
  }
  if (next.subproject_cwd === undefined && typeof next.subprojectCwd === "string") {
    next.subproject_cwd = next.subprojectCwd;
  }
  if (next.routing_ack === undefined && typeof next.routingAck === "string") {
    next.routing_ack = next.routingAck;
  }
  if (next.model_override === undefined && typeof next.modelOverride === "string") {
    next.model_override = next.modelOverride;
  }
  const {
    subtaskId: _subtaskIdCamel,
    subprojectCwd: _subprojectCwdCamel,
    routingAck: _routingAckCamel,
    modelOverride: _modelOverrideCamel,
    ...rest
  } = next;
  return rest;
}

/** Normalizes MCP `subtask_id` to internal `subtaskId` (TypeScript field naming). */
export const DispatchInputSchema = DispatchInputObjectSchema.transform((v) => {
  const { subtask_id, model_override, subproject_cwd, routing_ack, ...rest } = v;
  return {
    ...rest,
    ...(subtask_id !== undefined ? { subtaskId: subtask_id } : {}),
    ...(model_override !== undefined ? { modelOverride: model_override } : {}),
    ...(subproject_cwd !== undefined ? { subprojectCwd: subproject_cwd } : {}),
    ...(routing_ack !== undefined ? { routingAck: routing_ack } : {}),
  };
});

export const DispatchErrorCodeSchema = z.enum([
  "AUTH_ERROR",
  "NETWORK_ERROR",
  "TIMEOUT",
  "BUDGET_EXCEEDED",
  "CANCELLED",
  "INVALID_ROLE",
  "INVALID_ARGUMENT",
  "NO_OPUS_NESTED",
  "BUDGET_DESYNC",
  "ACP_ERROR",
  "UNKNOWN",
  "CLIENT_ERROR",
  "PLUGIN_UPDATER_LIFECYCLE_FAILED",
  // CLI subprocess categories derived from stderr classification. See
  // ./classify-stderr.ts. They intentionally live alongside the existing
  // dispatcher codes so consumers can switch on `error.code` uniformly.
  "CLI_RATE_LIMITED",
  "CLI_UNAUTHENTICATED",
  "CLI_NETWORK",
]);

/**
 * Structured action the orchestrating agent can offer the user.
 *
 * `redispatch`: retry the same dispatch with different arguments (e.g. the
 *   `FALLBACK` model). The agent builds a new `paradius_dispatch` call.
 * `slash_command`: instruct the user to invoke a Cursor slash-command
 *   (e.g. `/paradius-auth-cli` for re-authentication).
 */
export const RecoveryActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("redispatch"),
    label: z.string().min(1),
    args: z.object({
      model_override: z.string().min(1).optional(),
    }),
  }),
  z.object({
    kind: z.literal("slash_command"),
    label: z.string().min(1),
    command: z.string().min(1),
  }),
]);

/**
 * Shape of the recovery block attached to a classified failure. The
 * dispatcher fills this in after classifyStderr matched a bucket and after
 * (optionally) comparing CLI identity against IDE identity.
 */
export const DispatchRecoverySchema = z.object({
  /**
   * Suggested `model_override` alias the agent can offer for a retry
   * (typically "FALLBACK"). Absent when no safe fallback applies.
   */
  fallback_model: z.string().min(1).optional(),
  /** Identity drift between IDE and CLI, when detection ran and matched. */
  identity: z
    .object({
      ide: z.string().optional(),
      cli: z.string().optional(),
      mismatch: z.boolean(),
    })
    .optional(),
  /** Ordered list of concrete actions; first is typically the happy-path. */
  actions: z.array(RecoveryActionSchema).min(1),
});

export const DispatchWarningSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  detail: z.record(z.string(), z.unknown()).optional(),
});

export const DispatchOutputSchema = z.object({
  ok: z.boolean(),
  result: z.string(),
  session_id: z.string(),
  duration_ms: z.number(),
  usage: z.object({ input: z.number(), output: z.number(), cacheRead: z.number() }),
  tool_calls: z.number(),
  breadcrumb_path: z.string(),
  error: z
    .object({
      code: DispatchErrorCodeSchema,
      message: z.string(),
      non_json_stdout_tail: z.array(z.string()).optional(),
      /**
       * Last lines from `cursor-agent`'s stderr. Populated when the subagent
       * exits non-zero; kept alongside `non_json_stdout_tail` so root-cause
       * diagnosis does not require digging through `paradius.ndjson`.
       * Bounded at the PrintClient layer (see {@link NON_JSON_TAIL_MAX_LINES}).
       */
      stderr_tail: z.array(z.string()).optional(),
      /**
       * Short actionable next-step copy. Derived from classifyStderr (for CLI
       * subprocess failures) or assembled inline (for dispatcher-internal
       * failures). Optional because some failures are self-explanatory from
       * `message` alone.
       */
      hint: z.string().optional(),
      /**
       * Structured recovery options the orchestrating agent surfaces to the
       * user. Never set unilaterally — always present concrete choices;
       * never auto-retry. See {@link DispatchRecoverySchema}.
       */
      recovery: DispatchRecoverySchema.optional(),
    })
    .optional(),
  /**
   * Non-fatal advisories. Typically emitted when a dispatch succeeded but
   * something changed under the hood (e.g. a model override was applied).
   */
  warnings: z.array(DispatchWarningSchema).optional(),
  plan: z
    .object({
      path: z.string().min(1),
      subtasks: z
        .array(
          z.object({
            id: z.string().min(1),
            title: z.string().min(1),
          }),
        )
        .min(1),
    })
    .optional(),
  decisions: z.array(z.string().min(1)).optional(),
});

export type DispatchInput = z.infer<typeof DispatchInputSchema>;
export type DispatchOutput = z.infer<typeof DispatchOutputSchema>;
export type DispatchErrorCode = z.infer<typeof DispatchErrorCodeSchema>;
export type DispatchRecovery = z.infer<typeof DispatchRecoverySchema>;
export type DispatchWarning = z.infer<typeof DispatchWarningSchema>;
export type RecoveryAction = z.infer<typeof RecoveryActionSchema>;
