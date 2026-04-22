import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { realpathSync } from "node:fs";
import { mkdir, readFile, readdir, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
 * **Without a cwd** the path is a single global file (backward compatible):
 *   `$HOME/.paradius/active-session.json` (or `PARADIUS_ACTIVE_SESSION_ROOT` /
 *   `.cursor-session` fallbacks, same as before). **With a workspace cwd** the
 * path is sharded: `<base>/sessions/<cwdHash(cwd)>/active-session.json` so
 * concurrent workspaces do not clobber one another. Callers that cannot
 * provide the true workspace path still use the global row (last writer wins
 * for those tools only).
 *
 * TTL: entries older than {@link ACTIVE_SESSION_TTL_MS} are treated as stale
 * and ignored. This prevents a crashed chat from pinning a dead session id
 * forever.
 */

export const ActiveSessionSchema = z.object({
  session_id: z.string().min(1),
  workspace_cwd: z.string().min(1),
  activated_at: z.number().int().nonnegative(),
  pid: z.number().int().positive(),
  ide_email: z.string().email().optional(),
});

export type ActiveSession = z.infer<typeof ActiveSessionSchema>;

/** 24 h TTL. Covers a long session; still expires stale crashed-chat pins. */
export const ACTIVE_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Stabilizes a workspace path for sharding: symlink targets hash the same;
 * if `realpathSync` cannot run (e.g. missing path), the resolved absolute string is used.
 */
export function cwdHash(cwd: string): string {
  const absolute = resolve(cwd);
  let key: string;
  try {
    key = realpathSync(absolute);
  } catch {
    key = absolute;
  }
  return createHash("sha256").update(key, "utf8").digest("hex").slice(0, 16);
}

function baseDirForActiveSession(): string {
  const override = process.env.PARADIUS_ACTIVE_SESSION_ROOT?.trim();
  if (override) return override;
  const home = homedir();
  if (home) return join(home, ".paradius");
  return join(process.cwd(), ".cursor-session");
}

export function activeSessionPath(cwd?: string): string {
  const base = baseDirForActiveSession();
  if (cwd === undefined || cwd === "") {
    return join(base, "active-session.json");
  }
  return join(base, "sessions", cwdHash(cwd), "active-session.json");
}

export async function writeActiveSession(payload: ActiveSession, cwd?: string): Promise<void> {
  const data = ActiveSessionSchema.parse(payload);
  const path = activeSessionPath(cwd);
  try {
    await mkdir(dirname(path), { recursive: true });
    await atomicWrite(path, `${JSON.stringify(data)}\n`);
  } catch {
    /* registry is advisory; silent failure is OK */
  }
}

async function readActiveSessionAtPath(
  path: string,
  now: number = Date.now(),
): Promise<ActiveSession | null> {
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

export async function readActiveSession(
  cwd?: string,
  now: number = Date.now(),
): Promise<ActiveSession | null> {
  return readActiveSessionAtPath(activeSessionPath(cwd), now);
}

export async function readActiveSessionId(cwd?: string, now?: number): Promise<string | null> {
  const row = await readActiveSession(cwd, now);
  return row?.session_id ?? null;
}

/**
 * Newest sharded `active-session.json` by `activated_at` (TTL-valid rows only).
 * Ignores the legacy non-sharded `active-session.json` at the registry base.
 */
export async function resolveMostRecentActiveSessionId(
  now: number = Date.now(),
): Promise<string | null> {
  const base = baseDirForActiveSession();
  const sessionsRoot = join(base, "sessions");
  let entries: Dirent[];
  try {
    entries = await readdir(sessionsRoot, { withFileTypes: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return null;
  }
  let best: ActiveSession | null = null;
  for (const d of entries) {
    if (!d.isDirectory()) continue;
    const path = join(sessionsRoot, d.name, "active-session.json");
    const row = await readActiveSessionAtPath(path, now);
    if (!row) continue;
    if (!best || row.activated_at > best.activated_at) best = row;
  }
  return best?.session_id ?? null;
}
