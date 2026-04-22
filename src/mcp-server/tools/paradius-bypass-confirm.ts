import { z } from "zod";
import { consumePendingNonce } from "../../lib/bypass-nonce.js";
import { writeBypass } from "../../lib/bypass-state.js";
import { logParadius } from "../../lib/logger.js";
import { resolveToolSessionIdFromShards } from "../../lib/session-state.js";
import { buildBypassActivatedUserMessage } from "./paradius-bypass.js";

export const PARADIUS_BYPASS_CONFIRM_TOOL = {
  name: "paradius_bypass_confirm",
  description:
    "Second step of bypass activation: after `paradius_bypass` with action `on` returns " +
    "`pending_consent` and a nonce, the human operator confirms or denies via this tool. " +
    "`granted: true` activates bypass for the TTL stored in the pending record; " +
    "`granted: false` discards the request without activating.",
  inputSchema: {
    type: "object",
    properties: {
      nonce: {
        type: "string",
        description: "32-char hex nonce from the pending_consent response.",
      },
      granted: {
        type: "boolean",
        description: "True to activate bypass, false to deny.",
      },
      session_id: {
        type: "string",
        description:
          "Optional explicit session ID. Pass the value from the [PARADIUS_ACTIVE] block " +
          "when the MCP server cannot infer it from env (same as paradius_bypass).",
      },
    },
    required: ["nonce", "granted"],
  },
} as const;

const InputSchema = z.object({
  nonce: z.string().regex(/^[0-9a-f]{32}$/),
  granted: z.boolean(),
  session_id: z.string().min(1).max(128).optional(),
});

export async function handleParadiusBypassConfirm(
  rawArgs: unknown,
  cwd: string = process.cwd(),
): Promise<Record<string, unknown>> {
  try {
    const parsed = InputSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return { status: "invalid_input", error: parsed.error.message };
    }
    const sessionId = await resolveToolSessionIdFromShards(process.env, {
      ...(parsed.data.session_id !== undefined ? { explicitId: parsed.data.session_id } : {}),
    });
    const record = await consumePendingNonce(cwd, sessionId, parsed.data.nonce);
    if (!record) {
      return { status: "nonce_invalid_or_expired" };
    }
    if (!parsed.data.granted) {
      await logParadius(cwd, {
        event: "bypass_consent_denied",
        session_id: sessionId,
        reason: record.reason ?? null,
      });
      return { status: "denied_by_user" };
    }
    const ttlMinutes = record.ttl_minutes;
    const ttlMs = ttlMinutes * 60_000;
    const now = Date.now();
    const expiresAt = now + ttlMs;
    await writeBypass(cwd, {
      session_id: sessionId,
      activated_at: now,
      expires_at: expiresAt,
      reason: record.reason,
    });
    await logParadius(cwd, {
      event: "bypass_activated",
      session_id: sessionId,
      ttl_ms: ttlMs,
      reason: record.reason ?? null,
    });
    return {
      status: "activated",
      session_id: sessionId,
      expires_at: expiresAt,
      ttl_minutes: ttlMinutes,
      reason: record.reason ?? null,
      user_message: buildBypassActivatedUserMessage(expiresAt, ttlMinutes, record.reason),
    };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
