import { logParadius } from "../lib/logger.js";

export type DecisionsParseFenceTelemetry = "paradius-decisions" | "json" | "none";

export function logDecisionsParseFailed(
  cwd: string,
  opts: {
    sessionId: string;
    dispatchId: string;
    fence: DecisionsParseFenceTelemetry;
    reason?: string;
  },
): void {
  void logParadius(cwd, {
    event: "decisions_parse_failed",
    sessionId: opts.sessionId,
    dispatchId: opts.dispatchId,
    fence: opts.fence,
    ...(opts.reason ? { reason: opts.reason } : {}),
  }).catch(() => {
    /* never throw from telemetry */
  });
}
