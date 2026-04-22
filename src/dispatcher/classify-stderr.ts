/**
 * Stderr classification for `cursor-agent --print` subprocess failures.
 *
 * Pure. No I/O. Given the captured stderr tail (and optionally the exit code),
 * returns a structured classification that the dispatcher surfaces in
 * `DispatchOutput.error` so the orchestrating agent can convert the failure
 * into a useful conversation with the user — rather than hiding the cause
 * behind a generic `UNKNOWN`.
 *
 * The classifier intentionally returns a narrow vocabulary. Rich details
 * (identity drift, available fallback model, actionable slash commands) are
 * assembled higher up in {@link ../dispatcher/print-session.ts} where runtime
 * context is available.
 */

export type StderrCategory = "CLI_RATE_LIMITED" | "CLI_UNAUTHENTICATED" | "CLI_NETWORK" | "UNKNOWN";

export interface StderrClassification {
  /** Coarse bucket. Agents branch on this. */
  category: StderrCategory;
  /** One-line human-readable reason, suitable for embedding in user-facing copy. */
  reason: string;
  /** Longer actionable hint. Describes what the user can do next. */
  hint: string;
  /** Subset of the input lines that matched the category, for forensics. */
  matched: string[];
}

/**
 * Each rule: a category plus regexes that fire against any stderr line.
 * Order matters — first match wins, so place more specific rules above
 * broader catch-alls (e.g. rate-limit before unauthenticated, since 429s
 * may surface both "usage limit" and "upgrade your account" copy).
 */
interface ClassifierRule {
  category: Exclude<StderrCategory, "UNKNOWN">;
  patterns: RegExp[];
  reason: string;
  hint: string;
}

const RULES: ClassifierRule[] = [
  {
    category: "CLI_RATE_LIMITED",
    patterns: [
      /\busage\s+limit(s)?\b/i,
      /\brate[\s-]?limit(ed)?\b/i,
      /\btoo\s+many\s+requests\b/i,
      /\bspend\s+limit\b/i,
      /\busage\s+limits?\s+will\s+reset\b/i,
      /\bhttp\/\d\.\d\s+429\b/i,
      /\b429\s+too\s+many\b/i,
    ],
    reason: "The cursor-agent CLI account reached its usage quota.",
    hint:
      "Options: (1) retry on the free tier by re-dispatching with model_override='FALLBACK'; " +
      "(2) switch the CLI to a different account via /paradius-auth-cli; " +
      "(3) inspect which accounts are mismatched via /paradius-whoami.",
  },
  {
    category: "CLI_UNAUTHENTICATED",
    patterns: [
      /\bnot\s+(authenticated|signed\s+in|logged\s+in)\b/i,
      /\bsign\s+in\s+(to|required|before)\b/i,
      /\blogin\s+(required|to\s+continue)\b/i,
      /\bplease\s+(log\s*in|authenticate)\b/i,
      /\bunauthorized\b/i,
      /\bhttp\/\d\.\d\s+401\b/i,
      /\b401\s+unauthorized\b/i,
      /\binvalid\s+(auth\s+)?token\b/i,
      /\bauth(enticat(ion|ed))?\s+(failed|error)\b/i,
      /\bcursor[- ]agent\s+login\b/i,
    ],
    reason: "The cursor-agent CLI is not authenticated or its token is invalid.",
    hint:
      "Run /paradius-auth-cli to re-authenticate the CLI. If you just switched Cursor accounts in the IDE, " +
      "the CLI still holds the previous session token until you log in again. /paradius-whoami compares both identities.",
  },
  {
    category: "CLI_NETWORK",
    patterns: [
      /\bECONNREFUSED\b/,
      /\bECONNRESET\b/,
      /\bENOTFOUND\b/,
      /\bETIMEDOUT\b/,
      /\bEAI_AGAIN\b/,
      /\bfetch\s+failed\b/i,
      /\bnetwork\s+(error|unreachable)\b/i,
      /\bcould\s+not\s+connect\b/i,
      /\bconnection\s+(refused|reset|timed\s+out)\b/i,
      /\bdns\s+(lookup|resolution)\s+failed\b/i,
    ],
    reason: "The cursor-agent CLI could not reach the upstream service.",
    hint: "Check your network / VPN / proxy. Once connectivity is restored, retry the dispatch.",
  },
];

const UNKNOWN: StderrClassification = {
  category: "UNKNOWN",
  reason: "cursor-agent subprocess failed without a recognizable pattern in stderr.",
  hint: "Read stderr_tail for raw output. If the tail is empty, the CLI may have exited before writing — re-run with PARADIUS_DEBUG=1.",
  matched: [],
};

/**
 * Classify a stderr tail into a known failure bucket.
 *
 * @param stderrTail Bounded stderr lines as emitted by PrintRemoteError.stderrTail.
 * @returns Classification; always returns a value (falls back to UNKNOWN).
 */
export function classifyStderr(stderrTail: readonly string[]): StderrClassification {
  if (stderrTail.length === 0) return UNKNOWN;

  for (const rule of RULES) {
    const matched: string[] = [];
    for (const line of stderrTail) {
      if (rule.patterns.some((p) => p.test(line))) {
        matched.push(line);
      }
    }
    if (matched.length > 0) {
      return {
        category: rule.category,
        reason: rule.reason,
        hint: rule.hint,
        matched,
      };
    }
  }

  return UNKNOWN;
}
