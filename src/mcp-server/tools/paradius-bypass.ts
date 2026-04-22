import { z } from "zod";
import {
  PENDING_NONCE_TTL_MS,
  generateBypassNonce,
  writePendingNonce,
} from "../../lib/bypass-nonce.js";
import { clearBypass, readBypass } from "../../lib/bypass-state.js";
import { logParadius } from "../../lib/logger.js";
import { resolveToolSessionIdFromShards } from "../../lib/session-state.js";

export const PARADIUS_BYPASS_TOOL = {
  name: "paradius_bypass",
  description:
    "Session-scoped bypass: temporarily disable Paradius orchestration hooks (dispatch gate, shell mutator, " +
    "Task tool, agent CLI) for direct assistant work. Does not disable secret-file protection. " +
    "Activation is two-step: (1) `action: on` returns `pending_consent` with a nonce and " +
    "`confirmation_expires_at` (~2 min window). (2) The human operator calls `paradius_bypass_confirm` " +
    "with that nonce and `granted: true` to activate (or `granted: false` to cancel). " +
    "`action: off` clears an active bypass (always allowed). `action: status` reads state (always allowed).",
  inputSchema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["on", "off", "status"],
        description:
          "on = request bypass (pending until confirm), off = clear, status = read state.",
      },
      ttl_minutes: {
        type: "number",
        description: "TTL when bypass is activated after confirm; default 15, max 60.",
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

export function buildBypassActivatedUserMessage(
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
    const sessionId = await resolveToolSessionIdFromShards(process.env, {
      ...(parsed.data.session_id !== undefined ? { explicitId: parsed.data.session_id } : {}),
    });

    if (action === "on") {
      const ttlMinutes = parsed.data.ttl_minutes ?? 15;
      const now = Date.now();
      const nonce = generateBypassNonce();
      const confirmationExpiresAt = now + PENDING_NONCE_TTL_MS;
      await writePendingNonce(cwd, {
        nonce,
        session_id: sessionId,
        created_at: now,
        confirmation_expires_at: confirmationExpiresAt,
        ttl_minutes: ttlMinutes,
        reason,
      });
      await logParadius(cwd, {
        event: "bypass_consent_requested",
        session_id: sessionId,
        ttl_minutes: ttlMinutes,
        confirmation_ttl_ms: PENDING_NONCE_TTL_MS,
        reason: reason ?? null,
      });
      return {
        status: "pending_consent",
        nonce,
        session_id: sessionId,
        ttl_minutes: ttlMinutes,
        reason: reason ?? null,
        confirmation_expires_at: confirmationExpiresAt,
        user_message: [
          "PARADIUS BYPASS: consent required.",
          `Nonce: ${nonce} (use with paradius_bypass_confirm before it expires).`,
          `Confirmation deadline (ms since epoch): ${confirmationExpiresAt}.`,
          "Call paradius_bypass_confirm with { nonce, granted: true } after the human approves, or granted: false to cancel.",
        ].join("\n"),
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
