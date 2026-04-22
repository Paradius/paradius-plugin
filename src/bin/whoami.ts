/**
 * `paradius-whoami` — inspect the cursor-agent CLI identity.
 *
 * Why this exists: the Cursor IDE and the `cursor-agent` CLI keep **separate**
 * auth tokens. Switching accounts in the IDE does NOT rotate the CLI token,
 * which silently produces `CLI_RATE_LIMITED` / `CLI_UNAUTHENTICATED` failures
 * in every subsequent dispatch. This CLI surfaces the CLI identity so users
 * can spot the mismatch in a single command.
 *
 * Output modes:
 *   text (default) — human-readable summary + a one-line next-step hint.
 *   json           — machine-readable, embedded into DispatchOutput or diag probes.
 *
 * Exit codes:
 *   0 — identity fetched successfully; CLI and IDE agree (or IDE email unknown).
 *   2 — cursor-agent reported "not authenticated" (no error, just a signal).
 *   3 — `cursor-agent status` failed (binary missing / invocation error).
 *   4 — identity drift detected: CLI account differs from IDE account. The
 *       most actionable failure mode; callers (agent, scripts) should surface
 *       the `driftDetected: true` flag and suggest re-authentication.
 */

import { spawn } from "node:child_process";
import { resolveAgentBinary } from "../dispatcher/resolve-binary.js";
import { readActiveSession } from "../lib/active-session-registry.js";
import { readIdeIdentity } from "../lib/ide-identity.js";

/**
 * Shape of `cursor-agent status --format=json`.
 *
 * `userInfo` is populated when the CLI successfully resolves the account with
 * the Cursor backend. When the backend is unreachable (network hiccup, outage,
 * ratelimit against the identity endpoint) the CLI still reports
 * `isAuthenticated: true` but **omits `userInfo`** and includes an explanatory
 * `message` like `"Logged in (unable to fetch user details)"`. We surface that
 * message so the caller can distinguish "silent identity fetch failure" from
 * "fully authenticated".
 */
interface CursorAgentStatus {
  status?: string;
  isAuthenticated?: boolean;
  hasAccessToken?: boolean;
  hasRefreshToken?: boolean;
  message?: string;
  userInfo?: {
    email?: string;
    userId?: number | string;
    createdAt?: string;
  };
}

interface WhoamiResult {
  ok: boolean;
  authenticated: boolean;
  /** True iff we actually resolved an email/userId. False when the CLI is
   *  authenticated but the identity backend was unreachable. */
  identityResolved: boolean;
  email?: string;
  userId?: string;
  status: string;
  /** Forwarded from `cursor-agent` when `userInfo` is missing (e.g.
   *  "Logged in (unable to fetch user details)"). */
  backendMessage?: string;
  /** Email Cursor reports for the IDE (sentry scope primary, registry fallback). */
  ideEmail?: string;
  /** Provenance for `ideEmail` — helps debug "why didn't you see my switch?". */
  ideSource?: "sentry-scope" | "active-session-registry" | "env";
  /**
   * Null when we cannot check (missing CLI email, missing IDE email, or no
   * IDE identity resolvable). `false` when both emails are known and match;
   * `true` when both are known and differ.
   */
  driftDetected: boolean | null;
  hint?: string;
  raw?: CursorAgentStatus;
  error?: string;
}

interface IdeEmailResolution {
  email?: string;
  source?: WhoamiResult["ideSource"];
}

/**
 * Resolves the IDE account with falling provenance:
 *   1. Cursor's own sentry scope file — ground truth, updated live when the
 *      user switches accounts via the IDE UI. Independent of our hooks.
 *   2. Our active-session registry — captured by `session-start` from stdin.
 *      Fallback for edge cases where the scope file is unreadable (fresh
 *      install, sandboxing, custom Cursor builds).
 *   3. `CURSOR_USER_EMAIL` env — last-ditch, rarely set, but cheap to check.
 */
async function resolveIdeEmail(): Promise<IdeEmailResolution> {
  try {
    const ident = await readIdeIdentity();
    if (ident) return { email: ident.email, source: "sentry-scope" };
  } catch {
    // swallow: registry fallback next
  }
  try {
    const row = await readActiveSession(process.cwd());
    if (row?.ide_email) return { email: row.ide_email, source: "active-session-registry" };
  } catch {
    // swallow: env fallback next
  }
  const env = process.env.CURSOR_USER_EMAIL?.trim().toLowerCase();
  if (env && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env)) return { email: env, source: "env" };
  return {};
}

function computeDrift(cliEmail: string | undefined, ideEmail: string | undefined): boolean | null {
  if (!cliEmail || !ideEmail) return null;
  return cliEmail.trim().toLowerCase() !== ideEmail.trim().toLowerCase();
}

const TIMEOUT_MS = 10_000;

async function invokeCursorAgentStatus(): Promise<{
  stdout: string;
  stderr: string;
  code: number | null;
}> {
  const { command } = await resolveAgentBinary(undefined);
  return await new Promise((resolve, reject) => {
    const child = spawn(command, ["status", "--format=json"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (c: Buffer) => {
      stdout += c.toString("utf8");
    });
    child.stderr.on("data", (c: Buffer) => {
      stderr += c.toString("utf8");
    });
    const t = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`cursor-agent status timed out after ${TIMEOUT_MS}ms`));
    }, TIMEOUT_MS);
    t.unref?.();
    child.on("error", (err) => {
      clearTimeout(t);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(t);
      resolve({ stdout, stderr, code });
    });
  });
}

function parseStatus(stdout: string): CursorAgentStatus | null {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) return null;
  try {
    return JSON.parse(trimmed) as CursorAgentStatus;
  } catch {
    return null;
  }
}

async function collectIdentity(): Promise<WhoamiResult> {
  let invocation: { stdout: string; stderr: string; code: number | null };
  try {
    invocation = await invokeCursorAgentStatus();
  } catch (err) {
    return {
      ok: false,
      authenticated: false,
      status: "invocation_failed",
      error: err instanceof Error ? err.message : String(err),
      hint: "Could not run `cursor-agent status`. Ensure the cursor-agent binary is on PATH; reinstall from https://www.cursor.com if missing.",
    };
  }
  const { email: ideEmail, source: ideSource } = await resolveIdeEmail();
  const idePayload = ideEmail ? { ideEmail, ...(ideSource ? { ideSource } : {}) } : {};
  const raw = parseStatus(invocation.stdout);
  if (!raw) {
    return {
      ok: false,
      authenticated: false,
      identityResolved: false,
      driftDetected: null,
      status: "unparseable_output",
      ...idePayload,
      error: invocation.stderr.trim() || invocation.stdout.trim(),
      hint: "cursor-agent did not return parseable JSON. Upgrade the CLI and retry.",
    };
  }
  if (raw.isAuthenticated !== true) {
    return {
      ok: true,
      authenticated: false,
      identityResolved: false,
      driftDetected: null,
      status: raw.status ?? "not_authenticated",
      ...idePayload,
      raw,
      hint: "Not authenticated. Run `/paradius-auth-cli` to sign in.",
    };
  }
  const email = raw.userInfo?.email;
  const userId = raw.userInfo?.userId !== undefined ? String(raw.userInfo.userId) : undefined;
  const identityResolved = Boolean(email || userId);
  if (!identityResolved) {
    return {
      ok: true,
      authenticated: true,
      identityResolved: false,
      driftDetected: null,
      status: raw.status ?? "authenticated",
      ...idePayload,
      ...(raw.message ? { backendMessage: raw.message } : {}),
      raw,
      hint:
        "Tokens are valid but cursor-agent could not reach the Cursor backend to fetch " +
        "userInfo. Almost always this is a network restriction: you are running inside " +
        "Cursor's Shell sandbox which blocks api.cursor.com. Re-run with full network " +
        '(agent Shell → required_permissions: ["full_network"]) or run ' +
        "`pnpm paradius-whoami` directly in your own terminal. If it still fails with " +
        "unrestricted network, THEN it is a real backend/account issue and " +
        "`/paradius-auth-cli` is the right next step.",
    };
  }
  const driftDetected = computeDrift(email, ideEmail);
  const hint =
    driftDetected === true
      ? `IDENTITY DRIFT: IDE is signed in as ${ideEmail} but the cursor-agent CLI is signed in as ${email}. Your dispatches go through the CLI, so they hit the wrong account (explains CLI_RATE_LIMITED while the IDE still shows quota). Fix in two steps: (1) on cursor.com in your browser, make sure you are signed in as ${ideEmail} — switch accounts there if needed. (2) run \`/paradius-auth-cli\` to re-auth the CLI; it will open an OAuth page that picks up whatever account your browser currently has, and you will land on the right one.`
      : driftDetected === false
        ? `CLI and IDE agree on ${email}. No action needed.`
        : ideEmail
          ? `CLI is authenticated as ${email}. IDE email on record is ${ideEmail} but could not be compared (normalization mismatch?). Eyeball them to confirm.`
          : `CLI is authenticated as ${email}. Cursor's IDE-account file was not found on disk, so drift detection is disabled for this run. Confirm the IDE account matches by eye (Cursor sidebar → profile menu).`;
  return {
    ok: true,
    authenticated: true,
    identityResolved: true,
    driftDetected,
    status: raw.status ?? "authenticated",
    email,
    ...(userId ? { userId } : {}),
    ...idePayload,
    raw,
    hint,
  };
}

function formatText(result: WhoamiResult): string {
  const lines: string[] = [];
  lines.push("paradius-whoami — cursor-agent CLI identity");
  lines.push("");
  if (!result.ok) {
    lines.push(`  status : ERROR (${result.status})`);
    if (result.error) lines.push(`  error  : ${result.error}`);
    if (result.hint) lines.push(`  hint   : ${result.hint}`);
    return lines.join("\n");
  }
  if (!result.authenticated) {
    lines.push(`  status : ${result.status}`);
    if (result.hint) lines.push(`  hint   : ${result.hint}`);
    return lines.join("\n");
  }
  lines.push(`  status   : ${result.status}`);
  if (result.email) lines.push(`  cli      : ${result.email}`);
  if (result.userId) lines.push(`  userId   : ${result.userId}`);
  if (!result.identityResolved) {
    lines.push("  cli      : <unknown — backend did not return userInfo>");
    if (result.backendMessage) lines.push(`  detail   : ${result.backendMessage}`);
  }
  if (result.ideEmail) {
    const src = result.ideSource ? ` (${result.ideSource})` : "";
    lines.push(`  ide      : ${result.ideEmail}${src}`);
  }
  if (result.driftDetected === true) {
    lines.push("  drift    : YES (CLI ≠ IDE)");
  } else if (result.driftDetected === false) {
    lines.push("  drift    : no");
  }
  if (result.hint) {
    lines.push("");
    lines.push(`  ${result.hint}`);
  }
  return lines.join("\n");
}

function parseArgs(argv: string[]): { format: "text" | "json" } {
  let format: "text" | "json" = "text";
  for (const a of argv) {
    if (a === "--json" || a === "--format=json") format = "json";
    else if (a === "--text" || a === "--format=text") format = "text";
  }
  return { format };
}

async function main(): Promise<void> {
  const { format } = parseArgs(process.argv.slice(2));
  const result = await collectIdentity();
  if (format === "json") {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatText(result)}\n`);
  }
  if (!result.ok) process.exit(3);
  if (!result.authenticated) process.exit(2);
  if (result.driftDetected === true) process.exit(4);
  process.exit(0);
}

main().catch((err) => {
  process.stderr.write(
    `paradius-whoami: fatal: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(3);
});
