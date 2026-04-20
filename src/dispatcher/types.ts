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
  updater: z
    .object({
      changeLines: z.array(z.string().max(200)).max(20).optional(),
    })
    .optional(),
});

/**
 * Some MCP/tool runtimes surface `subtaskId` even when the wire payload used `subtask_id`.
 * Normalize to a single `subtask_id` before Zod (canonical MCP field is snake_case).
 */
export function normalizeMcpDispatchInput(raw: unknown): unknown {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o = raw as Record<string, unknown>;
  if (!("subtaskId" in o)) return raw;
  const next: Record<string, unknown> = { ...o };
  if (next.subtask_id === undefined && typeof next.subtaskId === "string") {
    next.subtask_id = next.subtaskId;
  }
  const { subtaskId: _subtaskIdCamel, ...rest } = next;
  return rest;
}

/** Normalizes MCP `subtask_id` to internal `subtaskId` (TypeScript field naming). */
export const DispatchInputSchema = DispatchInputObjectSchema.transform((v) => {
  const { subtask_id, ...rest } = v;
  return {
    ...rest,
    ...(subtask_id !== undefined ? { subtaskId: subtask_id } : {}),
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
]);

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
    })
    .optional(),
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
