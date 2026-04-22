import { randomBytes } from "node:crypto";
import { readFile, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";
import { bypassDir } from "./bypass-state.js";

export const PENDING_NONCE_TTL_MS = 120_000;

export const NonceRecordSchema = z.object({
  nonce: z.string().regex(/^[0-9a-f]{32}$/),
  session_id: z.string().min(1),
  created_at: z.number().int(),
  confirmation_expires_at: z.number().int(),
  ttl_minutes: z.number().int().min(1).max(60),
  reason: z.string().max(500).optional(),
});

export type NonceRecord = z.infer<typeof NonceRecordSchema>;

export function pendingNoncePath(cwd: string, sessionId: string): string {
  return join(bypassDir(cwd), `pending-${sessionId}.json`);
}

export function generateBypassNonce(): string {
  return randomBytes(16).toString("hex");
}

export async function writePendingNonce(cwd: string, record: NonceRecord): Promise<void> {
  await clearStalePendingNonces(cwd);
  const data = NonceRecordSchema.parse(record);
  const path = pendingNoncePath(cwd, data.session_id);
  await atomicWrite(path, `${JSON.stringify(data)}\n`);
}

export async function consumePendingNonce(
  cwd: string,
  sessionId: string,
  expectedNonce: string,
  now: number = Date.now(),
): Promise<NonceRecord | null> {
  const path = pendingNoncePath(cwd, sessionId);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw) as unknown;
  } catch {
    try {
      await unlink(path);
    } catch {
      /* ignore */
    }
    return null;
  }
  const parsed = NonceRecordSchema.safeParse(json);
  if (!parsed.success) {
    try {
      await unlink(path);
    } catch {
      /* ignore */
    }
    return null;
  }
  const data = parsed.data;
  if (data.session_id !== sessionId) return null;
  if (now > data.confirmation_expires_at) {
    try {
      await unlink(path);
    } catch {
      /* ignore */
    }
    return null;
  }
  if (data.nonce !== expectedNonce) return null;
  try {
    await unlink(path);
  } catch {
    return null;
  }
  return data;
}

export async function clearStalePendingNonces(
  cwd: string,
  now: number = Date.now(),
): Promise<void> {
  let names: string[];
  try {
    names = await readdir(bypassDir(cwd));
  } catch {
    return;
  }
  const dir = bypassDir(cwd);
  for (const name of names) {
    if (!name.startsWith("pending-") || !name.endsWith(".json")) continue;
    const path = join(dir, name);
    try {
      const raw = await readFile(path, "utf8");
      const json = JSON.parse(raw) as unknown;
      const parsed = NonceRecordSchema.safeParse(json);
      if (!parsed.success || now > parsed.data.confirmation_expires_at) {
        await unlink(path);
      }
    } catch {
      try {
        await unlink(path);
      } catch {
        /* ignore */
      }
    }
  }
}
