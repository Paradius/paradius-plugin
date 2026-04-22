import {
  type StderrCategory,
  type StderrClassification,
  classifyStderr,
} from "./classify-stderr.js";
import type { PrintRemoteError } from "./print-client.js";
import type { DispatchErrorCode, DispatchRecovery, RecoveryAction } from "./types.js";

/**
 * Shape of the enriched failure that {@link buildCliFailure} returns.
 *
 * Callers pass this into `failureOutput` (see ./dispatch-output.ts) to
 * produce the final {@link DispatchOutput}. Kept separate from
 * `failureOutput` so the enrichment is easy to unit-test without spinning
 * up the whole dispatch pipeline.
 */
export interface EnrichedFailure {
  code: DispatchErrorCode;
  message: string;
  stdoutTail: string[];
  stderrTail: string[];
  hint?: string;
  recovery?: DispatchRecovery;
}

const CATEGORY_TO_CODE: Record<StderrCategory, DispatchErrorCode> = {
  CLI_RATE_LIMITED: "CLI_RATE_LIMITED",
  CLI_UNAUTHENTICATED: "CLI_UNAUTHENTICATED",
  CLI_NETWORK: "CLI_NETWORK",
  UNKNOWN: "UNKNOWN",
};

/**
 * Build the recovery block for a classified CLI failure.
 *
 * We deliberately surface **multiple** actions and let the orchestrating
 * agent present them to the user as a menu. The dispatcher never retries
 * or re-authenticates on its own — the user always chooses (see
 * `CURSOR-INTEGRATION-BUGS.md` discussion on auto-retry hazards).
 */
function buildRecovery(classification: StderrClassification): DispatchRecovery | undefined {
  const actions: RecoveryAction[] = [];
  switch (classification.category) {
    case "CLI_RATE_LIMITED": {
      actions.push({
        kind: "redispatch",
        label: "Retry the same task on the free tier (composer-2 via FALLBACK alias).",
        args: { model_override: "FALLBACK" },
      });
      actions.push({
        kind: "slash_command",
        label: "Inspect CLI vs IDE identity to confirm you're on the expected account.",
        command: "/paradius-whoami",
      });
      actions.push({
        kind: "slash_command",
        label: "Sign the CLI into a different Cursor account.",
        command: "/paradius-auth-cli",
      });
      return { fallback_model: "FALLBACK", actions };
    }
    case "CLI_UNAUTHENTICATED": {
      actions.push({
        kind: "slash_command",
        label: "Re-authenticate the cursor-agent CLI.",
        command: "/paradius-auth-cli",
      });
      actions.push({
        kind: "slash_command",
        label: "Inspect CLI vs IDE identity first to understand the mismatch.",
        command: "/paradius-whoami",
      });
      return { actions };
    }
    case "CLI_NETWORK": {
      actions.push({
        kind: "redispatch",
        label: "Retry the same dispatch once connectivity is restored.",
        args: {},
      });
      return { actions };
    }
    default:
      return undefined;
  }
}

/**
 * Turn a `cursor-agent --print` subprocess failure into a structured,
 * agent-consumable failure. The resulting {@link EnrichedFailure}:
 *
 *   - preserves the raw `stderr_tail` for forensics,
 *   - classifies the failure so the MCP error code is meaningful,
 *   - supplies a 1-line `hint` the orchestrator can echo verbatim,
 *   - includes a `recovery` block with ordered user-facing actions.
 *
 * `fallbackMessage` is surfaced when the classifier cannot bucket the
 * failure (keeps the UNKNOWN path informative).
 */
export function buildCliFailure(
  err: unknown,
  fallbackMessage: string,
  printRemoteError?: PrintRemoteError,
): EnrichedFailure {
  const message =
    printRemoteError?.message ?? (err instanceof Error ? err.message : fallbackMessage);
  const stdoutTail = printRemoteError?.nonJsonTail?.filter((l) => l.length > 0) ?? [];
  const stderrTail = printRemoteError?.stderrTail() ?? [];
  const classification = classifyStderr(stderrTail);
  const code = CATEGORY_TO_CODE[classification.category];
  const recovery = buildRecovery(classification);

  return {
    code,
    message,
    stdoutTail,
    stderrTail,
    ...(classification.category !== "UNKNOWN" ? { hint: classification.hint } : {}),
    ...(recovery ? { recovery } : {}),
  };
}
