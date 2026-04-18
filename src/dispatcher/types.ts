import { z } from "zod";
import { PROFILES } from "../config/workspace/profiles.js";

// Dispatch surface types (plugin I/O).

export const DispatchInputSchema = z.object({
  role: z.string().min(1),
  task: z.string().min(1),
  context: z.array(z.string()).optional(),
  profile: z.enum(PROFILES).optional(),
  budget_tokens: z.number().positive().optional(),
  timeout_ms: z.number().positive().optional(),
});

export const DispatchErrorCodeSchema = z.enum([
  "AUTH_ERROR",
  "NETWORK_ERROR",
  "TIMEOUT",
  "BUDGET_EXCEEDED",
  "CANCELLED",
  "INVALID_ROLE",
  "ACP_ERROR",
  "UNKNOWN",
]);

export const DispatchOutputSchema = z.object({
  ok: z.boolean(),
  result: z.string(),
  session_id: z.string(),
  duration_ms: z.number(),
  usage: z.object({ input: z.number(), output: z.number(), cacheRead: z.number() }),
  tool_calls: z.number(),
  breadcrumb_path: z.string(),
  error: z.object({ code: DispatchErrorCodeSchema, message: z.string() }).optional(),
});

export type DispatchInput = z.infer<typeof DispatchInputSchema>;
export type DispatchOutput = z.infer<typeof DispatchOutputSchema>;
export type DispatchErrorCode = z.infer<typeof DispatchErrorCodeSchema>;
