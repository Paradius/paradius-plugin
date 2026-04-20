import { z } from "zod";
import { writeSessionDone } from "../../lib/session-complete.js";
import { sessionDir } from "../../lib/session-state.js";

export const PARADIUS_SESSION_COMPLETE_TOOL = {
  name: "paradius_session_complete",
  description:
    "Mark a Paradius session as completed by writing the .session.done marker. Call this AFTER review-gates Gate A and Gate B both pass, or when the user explicitly closes a session. Idempotent.",
  inputSchema: {
    type: "object",
    properties: {
      session_id: {
        type: "string",
        description: "Session id (PARADIUS_SESSION_ID / .cursor-session/<id>).",
      },
      outcome: {
        type: "string",
        enum: ["gates-passed", "user-closed", "other"],
        description: "Why the session is being closed. Defaults to 'other'.",
      },
      note: {
        type: "string",
        description: "Optional free-form note recorded alongside the marker.",
      },
    },
    required: ["session_id"],
  },
} as const;

const InputSchema = z.object({
  session_id: z.string().min(1),
  outcome: z.enum(["gates-passed", "user-closed", "other"]).optional(),
  note: z.string().optional(),
});

export type SessionCompleteResult =
  | { ok: true; marker_path: string }
  | { ok: false; error: { code: string; message: string } };

export async function handleParadiusSessionComplete(
  rawArgs: unknown,
  cwd: string = process.cwd(),
): Promise<SessionCompleteResult> {
  const parsed = InputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return { ok: false, error: { code: "INVALID_INPUT", message: parsed.error.message } };
  }
  try {
    const dir = sessionDir(parsed.data.session_id, cwd);
    const markerPath = await writeSessionDone(dir, {
      outcome: parsed.data.outcome,
      note: parsed.data.note,
    });
    return { ok: true, marker_path: markerPath };
  } catch (err) {
    return {
      ok: false,
      error: { code: "WRITE_FAILED", message: err instanceof Error ? err.message : String(err) },
    };
  }
}
