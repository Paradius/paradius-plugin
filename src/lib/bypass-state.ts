import { mkdir, readFile, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";

export const BypassPayloadSchema = z.object({
  session_id: z.string().min(1),
  activated_at: z.number().int().nonnegative(),
  expires_at: z.number().int().positive(),
  reason: z.string().max(500).optional(),
});

export type BypassPayload = z.infer<typeof BypassPayloadSchema>;

/**
 * Directory that holds bypass markers. The MCP server runs as a long-lived
 * global process (cwd = $HOME), but the hooks that consume these markers run
 * with cwd = workspace. A workspace-scoped path desynchronizes writer and
 * readers, so we default to a global location.
 *
 * Priority:
 *   1. `PARADIUS_BYPASS_ROOT` env — explicit override for tests.
 *   2. `$HOME/.paradius/bypass` — survives cwd mismatch across processes.
 *   3. `<cwd>/.cursor-session/bypass` — legacy fallback when $HOME is missing.
 */
export function bypassDir(cwd: string): string {
  const override = process.env.PARADIUS_BYPASS_ROOT?.trim();
  if (override) return override;
  const home = homedir();
  if (home) return join(home, ".paradius", "bypass");
  return join(cwd, ".cursor-session", "bypass");
}

export function bypassFilePath(cwd: string, sessionId: string): string {
  return join(bypassDir(cwd), `${sessionId}.json`);
}

/**
 * Returns null if missing, corrupt, invalid schema, expired, or session_id mismatch.
 * Never throws.
 */
export async function readBypass(
  cwd: string,
  sessionId: string,
  now: number = Date.now(),
): Promise<BypassPayload | null> {
  try {
    const path = bypassFilePath(cwd, sessionId);
    const raw = await readFile(path, "utf8");
    let json: unknown;
    try {
      json = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
    const parsed = BypassPayloadSchema.safeParse(json);
    if (!parsed.success) return null;
    const data = parsed.data;
    if (data.session_id !== sessionId) return null;
    if (data.expires_at <= now) {
      try {
        await unlink(path);
      } catch {
        /* ignore */
      }
      return null;
    }
    return data;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return null;
  }
}

export async function writeBypass(cwd: string, payload: BypassPayload): Promise<void> {
  const data = BypassPayloadSchema.parse(payload);
  const path = bypassFilePath(cwd, data.session_id);
  await mkdir(dirname(path), { recursive: true });
  await atomicWrite(path, `${JSON.stringify(data)}\n`);
}

export async function clearBypass(cwd: string, sessionId: string): Promise<boolean> {
  const path = bypassFilePath(cwd, sessionId);
  try {
    await unlink(path);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return false;
    return false;
  }
}

export async function isBypassed(cwd: string, sessionId: string, now?: number): Promise<boolean> {
  const row = await readBypass(cwd, sessionId, now);
  return row !== null;
}
