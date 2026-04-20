import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { Budget, getBudgetPath } from "../../config/budget.js";
import { atomicWrite } from "../../lib/atomic-write.js";
import { pathExists } from "../../lib/fs-utils.js";
import { scanGateEvidence } from "../../lib/gate-evidence.js";
import { logParadius } from "../../lib/logger.js";
import { readPreCompletionConfig } from "../../lib/pre-completion-config.js";
import { runPreCompletion } from "../../lib/pre-completion-verify.js";
import { InvalidSessionIdError, assertSessionId } from "../../lib/session-id.js";
import { writeSessionMarker } from "../../lib/session-marker.js";
import { sessionDir } from "../../lib/session-state.js";

export const PARADIUS_SESSION_COMPLETE_TOOL = {
  name: "paradius_session_complete",
  description:
    "Mark a Paradius session as completed by writing the .session.done marker. " +
    "When outcome='gates-passed' requires at least one code-reviewer and one verifier breadcrumb, " +
    "runs the workspace pre-completion command (default pnpm test from .paradius-precompletion.json), " +
    "and all dispatches must be terminal (unless outcome is 'user-closed' or 'force-closed'). " +
    "force-closed requires reason (≥20 chars) unless PARADIUS_ALLOW_ESCAPE_HATCHES=true. " +
    "user-closed requires env PARADIUS_CONFIRM_USER_CLOSE matching a server-issued challenge id unless PARADIUS_ALLOW_ESCAPE_HATCHES=true. " +
    "Error codes: INVALID_INPUT, INVALID_SESSION_ID, NO_GATE_EVIDENCE, RUNNING_DISPATCHES, PRE_COMPLETION_FAILED, WRITE_FAILED, REASON_REQUIRED, NEEDS_USER_CONFIRM.",
  inputSchema: {
    type: "object",
    properties: {
      session_id: {
        type: "string",
        description: "Session id (PARADIUS_SESSION_ID / .cursor-session/<id>).",
      },
      outcome: {
        type: "string",
        enum: ["gates-passed", "user-closed", "force-closed", "other"],
        description: "Why the session is being closed. Defaults to 'other'.",
      },
      note: {
        type: "string",
        description: "Optional free-form note recorded alongside the marker.",
      },
      reason: {
        type: "string",
        description:
          "Required for outcome=force-closed (min 20 chars) when escape hatches are gated.",
      },
      confirm_challenge_id: {
        type: "string",
        format: "uuid",
        description:
          "Echo the challenge_id from NEEDS_USER_CONFIRM together with PARADIUS_CONFIRM_USER_CLOSE.",
      },
    },
    required: ["session_id"],
  },
} as const;

const InputSchema = z.object({
  session_id: z.string().min(1),
  outcome: z.enum(["gates-passed", "user-closed", "force-closed", "other"]).optional(),
  note: z.string().optional(),
  reason: z.string().optional(),
  confirm_challenge_id: z.string().uuid().optional(),
});

export type SessionCompleteError =
  | "INVALID_INPUT"
  | "INVALID_SESSION_ID"
  | "NO_GATE_EVIDENCE"
  | "RUNNING_DISPATCHES"
  | "PRE_COMPLETION_FAILED"
  | "WRITE_FAILED"
  | "REASON_REQUIRED"
  | "NEEDS_USER_CONFIRM";

export type SessionCompleteResult =
  | { ok: true; marker_path: string }
  | {
      ok: false;
      error: { code: SessionCompleteError; message: string; challenge_id?: string };
    };

function allowEscapeHatches(): boolean {
  return process.env.PARADIUS_ALLOW_ESCAPE_HATCHES === "true";
}

export async function handleParadiusSessionComplete(
  rawArgs: unknown,
  cwd: string = process.cwd(),
): Promise<SessionCompleteResult> {
  const parsed = InputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return { ok: false, error: { code: "INVALID_INPUT", message: parsed.error.message } };
  }
  try {
    assertSessionId(parsed.data.session_id);
  } catch (err) {
    if (err instanceof InvalidSessionIdError) {
      return { ok: false, error: { code: "INVALID_SESSION_ID", message: err.message } };
    }
    throw err;
  }
  const outcome = parsed.data.outcome ?? "other";
  const sessionId = parsed.data.session_id;
  const dir = sessionDir(sessionId, cwd);

  const budget = new Budget(getBudgetPath(cwd, sessionId), {
    sessionId,
  });
  const state = await budget.loadOrInit();
  const tokensTotal =
    state.tokens_accumulated.input +
    state.tokens_accumulated.output +
    state.tokens_accumulated.cacheRead;
  const stats = {
    ok: state.dispatches.filter((d) => d.status === "ok").length,
    fail: state.dispatches.filter((d) => d.status === "fail").length,
    trunc: state.dispatches.filter((d) => d.status === "trunc").length,
    running: state.dispatches.filter((d) => d.status === "running").length,
    total_cost_tokens: tokensTotal,
  };

  const hatchesAllowed = allowEscapeHatches();

  if (!hatchesAllowed && outcome === "force-closed") {
    const reason = parsed.data.reason?.trim() ?? "";
    if (reason.length < 20) {
      return {
        ok: false,
        error: {
          code: "REASON_REQUIRED",
          message:
            "force-closed requires a reason >=20 chars (or set PARADIUS_ALLOW_ESCAPE_HATCHES=true)",
        },
      };
    }
  }

  if (!hatchesAllowed && outcome === "user-closed") {
    const challengeDir = join(cwd, ".cursor-session", "close-challenges");
    const cid = parsed.data.confirm_challenge_id?.trim();
    const envConfirm = process.env.PARADIUS_CONFIRM_USER_CLOSE?.trim();
    if (!cid || envConfirm !== cid) {
      const id = randomUUID();
      await atomicWrite(
        join(challengeDir, `${id}.json`),
        JSON.stringify({
          session_id: sessionId,
          created_at: new Date().toISOString(),
        }),
      );
      return {
        ok: false,
        error: {
          code: "NEEDS_USER_CONFIRM",
          message: "Set PARADIUS_CONFIRM_USER_CLOSE=<id> and pass confirm_challenge_id, then retry",
          challenge_id: id,
        },
      };
    }
    const challengePath = join(challengeDir, `${cid}.json`);
    if (!(await pathExists(challengePath))) {
      const id = randomUUID();
      await atomicWrite(
        join(challengeDir, `${id}.json`),
        JSON.stringify({
          session_id: sessionId,
          created_at: new Date().toISOString(),
        }),
      );
      return {
        ok: false,
        error: {
          code: "NEEDS_USER_CONFIRM",
          message: "Set PARADIUS_CONFIRM_USER_CLOSE=<id> and pass confirm_challenge_id, then retry",
          challenge_id: id,
        },
      };
    }
    await unlink(challengePath);
    await logParadius(cwd, {
      event: "session.user_close_confirmed",
      sessionId,
      challenge_id: cid,
    });
  }

  if (outcome !== "force-closed" && outcome !== "user-closed") {
    if (stats.running > 0) {
      return {
        ok: false,
        error: {
          code: "RUNNING_DISPATCHES",
          message: `cannot close: ${String(stats.running)} dispatch(es) still 'running'. Use outcome='force-closed' to override.`,
        },
      };
    }
  }

  const evidence = await scanGateEvidence(dir);
  if (outcome === "gates-passed" && !evidence.sufficient) {
    return {
      ok: false,
      error: {
        code: "NO_GATE_EVIDENCE",
        message: `gates-passed requires ≥1 reviewer breadcrumb and ≥1 verifier breadcrumb. Found reviewers=${String(evidence.reviewer_breadcrumbs.length)}, verifiers=${String(evidence.verifier_breadcrumbs.length)}.`,
      },
    };
  }

  let markerNote = parsed.data.note;
  if (outcome === "gates-passed") {
    const pcCfg = await readPreCompletionConfig(cwd);
    const pcRes = await runPreCompletion(pcCfg, cwd);
    if (!pcRes.ok && pcRes.required) {
      return {
        ok: false,
        error: {
          code: "PRE_COMPLETION_FAILED",
          message:
            `Pre-completion test failed (exit=${String(pcRes.exit_code)}${pcRes.timed_out ? ", timed out" : ""}). ` +
            `Command: '${pcRes.command}'. Last stderr: ${pcRes.stderr_tail.slice(-300)}`,
        },
      };
    }
    if (!pcRes.ok && !pcRes.required) {
      const warn = `[pre-completion warning] ${pcRes.command} exited ${String(pcRes.exit_code)}${pcRes.timed_out ? " (timed out)" : ""}`;
      markerNote = markerNote ? `${markerNote}\n${warn}` : warn;
    }
  }

  if (!hatchesAllowed && outcome === "force-closed") {
    const reason = parsed.data.reason?.trim() ?? "";
    await logParadius(cwd, {
      event: "session.force_close",
      sessionId,
      reason,
    });
  }

  try {
    const markerPath = await writeSessionMarker(dir, {
      outcome,
      note: markerNote,
      dispatch_stats: stats,
      gate_evidence:
        outcome === "gates-passed"
          ? {
              reviewer_breadcrumbs: evidence.reviewer_breadcrumbs,
              verifier_breadcrumbs: evidence.verifier_breadcrumbs,
            }
          : null,
    });
    return { ok: true, marker_path: markerPath };
  } catch (err) {
    return {
      ok: false,
      error: { code: "WRITE_FAILED", message: err instanceof Error ? err.message : String(err) },
    };
  }
}
