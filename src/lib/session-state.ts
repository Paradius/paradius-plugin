import { randomUUID } from "node:crypto";
import { access, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  readActiveSessionId,
  resolveMostRecentActiveSessionId,
} from "./active-session-registry.js";
import { isProcessAlive } from "./file-lock-payload.js";
import { InvalidSessionIdError, assertSessionId, isValidSessionId } from "./session-id.js";

/**
 * Sentinel session id used when PARADIUS_SESSION_ID is absent/empty.
 *
 * Both the `before-mcp-dispatch` hook and the dispatcher MUST agree on this
 * fallback so that budget caps are checked and persisted against the same
 * file (`.cursor-session/budget/unknown.json`). Otherwise the cap evaporates
 * when `session-start` fails silently or MCP runs outside Cursor.
 */
export const UNKNOWN_SESSION_ID = "unknown";

export interface ResolveSessionIdOptions {
  /** Explicit override that takes priority over the env var. Must be a valid session id. */
  explicitId?: string;
  /**
   * When false, an absent/empty env var throws instead of returning
   * {@link UNKNOWN_SESSION_ID}. Defaults to true.
   */
  allowUnknownFallback?: boolean;
}

/**
 * Resolve the current session id.
 *
 * Priority order:
 *   1. `opts.explicitId` (when provided and valid)
 *   2. `env.PARADIUS_SESSION_ID` (when set and valid)
 *   3. {@link UNKNOWN_SESSION_ID} literal (shared with the hook side)
 *
 * IMPORTANT: this function intentionally does NOT mint a fresh UUID when the
 * env var is missing. Minting a random id here previously caused hook/dispatcher
 * to disagree on the budget file path, silently bypassing dispatch caps. Use
 * {@link generateDispatchId} for per-dispatch trace ids instead.
 */
export function resolveSessionId(
  env: NodeJS.ProcessEnv = process.env,
  opts: ResolveSessionIdOptions = {},
): string {
  const { explicitId, allowUnknownFallback = true } = opts;
  if (explicitId !== undefined) {
    if (!isValidSessionId(explicitId)) throw new InvalidSessionIdError(explicitId);
    return explicitId;
  }
  const raw = env.PARADIUS_SESSION_ID?.trim();
  if (raw && isValidSessionId(raw)) return raw;
  if (raw && !isValidSessionId(raw)) {
    process.stderr.write(
      `[session-state] ignoring invalid PARADIUS_SESSION_ID=${JSON.stringify(raw)}; using "${UNKNOWN_SESSION_ID}" fallback\n`,
    );
  }
  if (!allowUnknownFallback) {
    throw new InvalidSessionIdError(raw ?? null);
  }
  return UNKNOWN_SESSION_ID;
}

/**
 * MCP-tool-side resolver. Same priority chain as {@link resolveSessionId} but
 * falls back to the {@link readActiveSessionId} registry file BEFORE returning
 * {@link UNKNOWN_SESSION_ID}. The MCP server is a long-lived process whose
 * env is frozen at boot, so `PARADIUS_SESSION_ID` is never populated per-chat;
 * the registry is written by `session-start` each time a chat opens (Bug 18).
 *
 * Client-side hooks use {@link resolveToolSessionId} with the workspace cwd
 * from the hook payload so the sharded registry matches the open folder.
 * MCP long-lived tools without a reliable workspace cwd use
 * {@link resolveToolSessionIdFromShards} instead of passing `process.cwd()`.
 *
 * @param cwdForRegistry When set, reads the sharded or global registry for that
 *   path before falling back to {@link UNKNOWN_SESSION_ID}.
 */
export async function resolveToolSessionId(
  env: NodeJS.ProcessEnv = process.env,
  opts: ResolveSessionIdOptions = {},
  cwdForRegistry?: string,
): Promise<string> {
  const { explicitId } = opts;
  if (explicitId !== undefined) {
    if (!isValidSessionId(explicitId)) throw new InvalidSessionIdError(explicitId);
    return explicitId;
  }
  const raw = env.PARADIUS_SESSION_ID?.trim();
  if (raw && isValidSessionId(raw)) return raw;
  const fromRegistry = await readActiveSessionId(cwdForRegistry);
  if (fromRegistry && isValidSessionId(fromRegistry)) return fromRegistry;
  return UNKNOWN_SESSION_ID;
}

/**
 * MCP tool resolver when no workspace cwd is available: uses env, then the most
 * recently activated sharded registry row (concurrent workspaces: most recent wins).
 */
export async function resolveToolSessionIdFromShards(
  env: NodeJS.ProcessEnv = process.env,
  opts: ResolveSessionIdOptions = {},
): Promise<string> {
  const { explicitId } = opts;
  if (explicitId !== undefined) {
    if (!isValidSessionId(explicitId)) throw new InvalidSessionIdError(explicitId);
    return explicitId;
  }
  const raw = env.PARADIUS_SESSION_ID?.trim();
  if (raw && isValidSessionId(raw)) return raw;
  const fromShards = await resolveMostRecentActiveSessionId();
  if (fromShards && isValidSessionId(fromShards)) return fromShards;
  return UNKNOWN_SESSION_ID;
}

/**
 * Mint a fresh, unique trace id for a single dispatch.
 *
 * Callers that need per-invocation uniqueness (dispatch ids, correlation ids)
 * MUST use this instead of {@link resolveSessionId}: the session id may legally
 * resolve to the shared {@link UNKNOWN_SESSION_ID} sentinel, but every dispatch
 * still needs its own id for logging and nested-opus detection.
 */
export function generateDispatchId(): string {
  return randomUUID();
}

export function sessionDir(sessionId: string, workspaceRoot: string): string {
  assertSessionId(sessionId);
  return join(workspaceRoot, ".cursor-session", sessionId);
}

export interface LiveLock {
  pid: number;
  started_at: string;
}

export async function warnIfSessionIdShared(
  sessionId: string,
  workspaceRoot: string,
  opts: { selfPid: number },
): Promise<boolean> {
  const dir = sessionDir(sessionId, workspaceRoot);
  const lockPath = join(dir, ".live.lock");
  try {
    await access(lockPath);
  } catch {
    try {
      await writeFile(
        lockPath,
        JSON.stringify({ pid: opts.selfPid, started_at: new Date().toISOString() }),
      );
    } catch {
      /* ignore */
    }
    return false;
  }
  try {
    const raw = await readFile(lockPath, "utf8");
    const parsed = JSON.parse(raw) as LiveLock;
    if (parsed.pid === opts.selfPid) return false;
    // Use the hardened liveness probe so a seccomp-filtered process.kill
    // (EACCES from the agent sandbox, EPERM from a foreign uid, etc.) does
    // not cause us to mistakenly wipe an in-use session lock.
    if (isProcessAlive(parsed.pid)) {
      process.stderr.write(
        `[session-state] PARADIUS_SESSION_ID=${sessionId} shared with pid=${String(parsed.pid)}. Dispatches will interleave. Consider unsetting PARADIUS_SESSION_ID.\n`,
      );
      return true;
    }
    await unlink(lockPath).catch(() => {});
    await writeFile(
      lockPath,
      JSON.stringify({ pid: opts.selfPid, started_at: new Date().toISOString() }),
    );
    return false;
  } catch {
    return false;
  }
}
