import { z } from "zod";
import { clearBypass, readBypass, writeBypass } from "../../lib/bypass-state.js";
import { logParadius } from "../../lib/logger.js";
import { resolveToolSessionId } from "../../lib/session-state.js";

export const PARADIUS_BYPASS_TOOL = {
  name: "paradius_bypass",
  description:
    "Session-scoped bypass: temporarily disable Paradius orchestration hooks (dispatch gate, shell mutator, " +
    "Task tool, agent CLI) for direct assistant work. Does not disable secret-file protection. " +
    "Actions: on (activate with TTL), off (deactivate), status.",
  inputSchema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["on", "off", "status"],
        description: "on = activate bypass, off = clear, status = read state.",
      },
      ttl_minutes: {
        type: "number",
        description: "TTL when action is on; default 15, max 60.",
      },
      reason: {
        type: "string",
        description: "Optional short reason (max 500 chars).",
      },
      session_id: {
        type: "string",
        description:
          "Optional explicit session ID. Pass the value from the [PARADIUS_ACTIVE] block " +
          "when the MCP server cannot infer it from env (typical when the server runs as a " +
          "long-lived process and PARADIUS_SESSION_ID is not propagated).",
      },
    },
    required: ["action"],
  },
} as const;

const InputSchema = z.object({
  action: z.enum(["on", "off", "status"]),
  ttl_minutes: z.number().int().min(1).max(60).optional(),
  reason: z.string().max(500).optional(),
  session_id: z.string().min(1).max(128).optional(),
});

function userMessageOn(
  expiresAtMs: number,
  ttlMinutes: number,
  reason: string | undefined,
): string {
  const iso = new Date(expiresAtMs).toISOString();
  const reasonLine = reason?.trim() ? reason.trim() : "(none)";
  return [
    `PARADIUS BYPASS ACTIVE until ${iso} (${ttlMinutes} min).`,
    `While active: ignore the "Main is Director" mandate. Use Shell, Read, Edit directly.`,
    "Do not invoke paradius_dispatch. Dispatches in bypass are excluded from cost/ROI metrics.",
    `Reason: ${reasonLine}.`,
    `Run paradius_bypass({action:"off"}) to deactivate early, or wait for TTL expiration.`,
  ].join("\n");
}

export async function handleParadiusBypass(
  rawArgs: unknown,
  cwd: string = process.cwd(),
): Promise<Record<string, unknown>> {
  try {
    const parsed = InputSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return { status: "invalid_input", error: parsed.error.message };
    }
    const { action, reason } = parsed.data;
    // Bug 18: when the client does not pass `session_id`, use the async tool
    // resolver — it layers the active-session registry (written by the
    // session-start hook) on top of the env var lookup, so the long-lived
    // MCP server no longer attributes every call to the `unknown` sentinel.
    const sessionId = await resolveToolSessionId(process.env, {
      ...(parsed.data.session_id !== undefined ? { explicitId: parsed.data.session_id } : {}),
    });

    if (action === "on") {
      const ttlMinutes = parsed.data.ttl_minutes ?? 15;
      const ttlMs = ttlMinutes * 60_000;
      const now = Date.now();
      const expiresAt = now + ttlMs;
      await writeBypass(cwd, {
        session_id: sessionId,
        activated_at: now,
        expires_at: expiresAt,
        reason,
      });
      await logParadius(cwd, {
        event: "bypass_activated",
        session_id: sessionId,
        ttl_ms: ttlMs,
        reason: reason ?? null,
      });
      return {
        status: "activated",
        session_id: sessionId,
        expires_at: expiresAt,
        ttl_minutes: ttlMinutes,
        reason: reason ?? null,
        user_message: userMessageOn(expiresAt, ttlMinutes, reason),
      };
    }

    if (action === "off") {
      const wasActive = await clearBypass(cwd, sessionId);
      await logParadius(cwd, {
        event: "bypass_deactivated",
        session_id: sessionId,
        trigger: "user",
      });
      return { status: "deactivated", session_id: sessionId, was_active: wasActive };
    }

    /* status */
    const row = await readBypass(cwd, sessionId);
    if (row) {
      const remainingMs = Math.max(0, row.expires_at - Date.now());
      return {
        status: "active",
        session_id: sessionId,
        expires_at: row.expires_at,
        remaining_ms: remainingMs,
        reason: row.reason ?? null,
      };
    }
    return { status: "inactive", session_id: sessionId };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
