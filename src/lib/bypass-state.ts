import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";

export const BypassPayloadSchema = z.object({
  session_id: z.string().min(1),
  activated_at: z.number().int().nonnegative(),
  expires_at: z.number().int().positive(),
  reason: z.string().max(500).optional(),
});

export type BypassPayload = z.infer<typeof BypassPayloadSchema>;

export function bypassFilePath(cwd: string, sessionId: string): string {
  return join(cwd, ".cursor-session", "bypass", `${sessionId}.json`);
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
