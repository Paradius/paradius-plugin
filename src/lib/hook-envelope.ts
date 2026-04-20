import { z } from "zod";

export const HookEnvelopeSchema = z
  .object({
    tool_name: z.string().optional(),
    tool_input: z.unknown().optional(),
    tool_output: z.unknown().optional(),
    cwd: z.string().optional(),
    session_id: z.string().optional(),
  })
  .passthrough();

export type HookEnvelope = z.infer<typeof HookEnvelopeSchema>;
