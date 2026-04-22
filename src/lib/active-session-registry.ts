import { mkdir, readFile, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";

/**
 * Active-session registry. Solves Bug 18.
 *
 * The MCP server (paradius_bypass, paradius_session_complete, paradius_dashboard)
 * runs as a long-lived process spawned by Cursor with a fixed env. It therefore
 * cannot read `PARADIUS_SESSION_ID` from env for per-request attribution — that
 * variable is only set inside the chat-session hook subprocess (session-start).
 *
 * The `session-start` hook DOES know the session id (Cursor sends it via stdin)
 * and the workspace cwd (via {@link resolveWorkspaceCwd}). It writes the tuple
 * here. MCP tools read it as a fallback when `session_id` was not passed
 * explicitly and `PARADIUS_SESSION_ID` env is empty.
 *
 * Location: `$HOME/.paradius/active-session.json` (global, matches
 * `bypassDir()`'s convention so writers and readers never desync when cwd
 * mismatches across processes).
 *
 * TTL: entries older than {@link ACTIVE_SESSION_TTL_MS} are treated as stale
 * and ignored. This prevents a crashed chat from pinning a dead session id
 * forever.
 *
 * Multi-workspace limitation: the registry holds a single row (last writer
 * wins). That matches Cursor's own MCP model where a single long-lived MCP
 * server process serves every open chat; there is no per-call session
 * discrimination we could do better than "most recent". When the user opens
 * two chats and uses `paradius_bypass` in the older one, attribution falls
 * back to the most recent registered session id. Acceptable; bypass is
 * idempotent and the session id field is informational.
 */

export const ActiveSessionSchema = z.object({
  session_id: z.string().min(1),
  workspace_cwd: z.string().min(1),
  activated_at: z.number().int().nonnegative(),
  pid: z.number().int().positive(),
  /**
   * Email Cursor reports for the IDE user (from stdin `user_email` or env
   * `CURSOR_USER_EMAIL`). Stored so out-of-process tools — notably
   * `paradius-whoami` — can diff it against the cursor-agent CLI identity
   * and flag account drift without the user having to eyeball two emails.
   */
  ide_email: z.string().email().optional(),
});

export type ActiveSession = z.infer<typeof ActiveSessionSchema>;

/** 8 h TTL. Long enough for a normal workday, short enough to self-heal. */
export const ACTIVE_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export function activeSessionPath(): string {
  const override = process.env.PARADIUS_ACTIVE_SESSION_ROOT?.trim();
  if (override) return join(override, "active-session.json");
  const home = homedir();
  if (home) return join(home, ".paradius", "active-session.json");
  return join(process.cwd(), ".cursor-session", "active-session.json");
}

/** Overwrites the registry with the current session. Never throws. */
export async function writeActiveSession(payload: ActiveSession): Promise<void> {
  const data = ActiveSessionSchema.parse(payload);
  const path = activeSessionPath();
  try {
    await mkdir(dirname(path), { recursive: true });
    await atomicWrite(path, `${JSON.stringify(data)}\n`);
  } catch {
    /* registry is advisory; silent failure is OK */
  }
}

/** Returns the active session payload or null (missing, corrupt, stale). */
export async function readActiveSession(now: number = Date.now()): Promise<ActiveSession | null> {
  const path = activeSessionPath();
  try {
    const raw = await readFile(path, "utf8");
    let json: unknown;
    try {
      json = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
    const parsed = ActiveSessionSchema.safeParse(json);
    if (!parsed.success) return null;
    if (now - parsed.data.activated_at > ACTIVE_SESSION_TTL_MS) {
      try {
        await unlink(path);
      } catch {
        /* ignore */
      }
      return null;
    }
    return parsed.data;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return null;
  }
}

/** Returns the active session_id or null. Convenience wrapper. */
export async function readActiveSessionId(now?: number): Promise<string | null> {
  const row = await readActiveSession(now);
  return row?.session_id ?? null;
}
