import { z } from "zod";
import { formatSessionMarkdown, reconstruct } from "../../lib/session-reconstruction.js";

export const PARADIUS_RECOVER_SESSION_TOOL = {
  name: "paradius_recover_session",
  description:
    "Rebuild a markdown summary of a prior Paradius session from budget + breadcrumbs (recovery).",
  inputSchema: {
    type: "object",
    properties: {
      session_id: {
        type: "string",
        description: "Session id (PARADIUS_SESSION_ID / .cursor-session/<id>).",
      },
    },
    required: ["session_id"],
  },
} as const;

const InputSchema = z.object({
  session_id: z.string().min(1),
});

export type RecoverSessionResult =
  | { ok: true; summary_markdown: string; structured: Awaited<ReturnType<typeof reconstruct>> }
  | { ok: false; error: { code: string; message: string } };

export async function handleParadiusRecoverSession(
  rawArgs: unknown,
): Promise<RecoverSessionResult> {
  const parsed = InputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "INVALID_INPUT", message: parsed.error.message },
    };
  }
  try {
    const structured = await reconstruct(parsed.data.session_id);
    return {
      ok: true,
      summary_markdown: formatSessionMarkdown(structured),
      structured,
    };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}
