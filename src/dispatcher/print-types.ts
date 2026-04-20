import { z } from "zod";

export const PrintSystemInitSchema = z
  .object({
    type: z.literal("system"),
    subtype: z.literal("init"),
    session_id: z.string(),
    model: z.string(),
    permissionMode: z.string().optional(),
    apiKeySource: z.string().optional(),
    cwd: z.string().optional(),
  })
  .passthrough();

export const PrintUserSchema = z
  .object({
    type: z.literal("user"),
    message: z.object({ role: z.literal("user"), content: z.array(z.unknown()) }),
    session_id: z.string(),
  })
  .passthrough();

export const PrintAssistantSchema = z
  .object({
    type: z.literal("assistant"),
    message: z.object({
      role: z.literal("assistant"),
      content: z.array(z.object({ type: z.literal("text"), text: z.string() })),
    }),
    session_id: z.string(),
    timestamp_ms: z.number().optional(),
  })
  .passthrough();

export const PrintToolCallSchema = z
  .object({
    type: z.literal("tool_call"),
    subtype: z.enum(["started", "completed"]),
    call_id: z.string(),
    tool_call: z.record(z.string(), z.unknown()),
    model_call_id: z.string().optional(),
    session_id: z.string(),
    timestamp_ms: z.number().optional(),
  })
  .passthrough();

export const PrintUsageSchema = z
  .object({
    inputTokens: z.number().nonnegative().default(0),
    outputTokens: z.number().nonnegative().default(0),
    cacheReadTokens: z.number().nonnegative().default(0),
    cacheWriteTokens: z.number().nonnegative().default(0),
  })
  .passthrough();

export const PrintResultSchema = z
  .object({
    type: z.literal("result"),
    subtype: z.enum(["success", "error"]),
    duration_ms: z.number().optional(),
    duration_api_ms: z.number().optional(),
    is_error: z.boolean(),
    result: z.string().optional(),
    session_id: z.string(),
    request_id: z.string().optional(),
    usage: PrintUsageSchema.optional(),
  })
  .passthrough();

export const PrintStreamEventSchema = z.discriminatedUnion("type", [
  PrintSystemInitSchema,
  PrintUserSchema,
  PrintAssistantSchema,
  PrintToolCallSchema,
  PrintResultSchema,
]);

export type PrintStreamEvent = z.infer<typeof PrintStreamEventSchema>;
export type PrintSystemInit = z.infer<typeof PrintSystemInitSchema>;
export type PrintAssistant = z.infer<typeof PrintAssistantSchema>;
export type PrintToolCall = z.infer<typeof PrintToolCallSchema>;
export type PrintResult = z.infer<typeof PrintResultSchema>;
export type PrintUsage = z.infer<typeof PrintUsageSchema>;

export interface PrintRunInput {
  prompt: string;
  model: string;
  mode?: "plan" | "ask";
}

/**
 * Extract the destructive intent of a tool_call event by inspecting the
 * `tool_call` map keys (e.g. `readToolCall`, `editToolCall`, `writeToolCall`,
 * `shellToolCall`). Returns one of: "read" | "edit" | "write" | "shell" | "other".
 */
export function toolCallKind(evt: PrintToolCall): string {
  const keys = Object.keys(evt.tool_call);
  for (const key of keys) {
    const normalized = key.replace(/ToolCall$/i, "").toLowerCase();
    if (["edit", "write", "create", "shell", "read"].includes(normalized)) return normalized;
  }
  return "other";
}
