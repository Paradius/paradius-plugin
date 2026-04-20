import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { z } from "zod";

export const LockPayloadSchema = z.object({
  version: z.literal(1),
  pid: z.number().int().positive(),
  hostname: z.string().min(1),
  acquired_at: z.string(),
  /**
   * Short random hex string written at acquire time, re-checked at release.
   * Lets a holder confirm the lock file on disk is still theirs before unlinking.
   * Optional for backward compat with pre-P0-2 payloads.
   */
  nonce: z.string().min(1).optional(),
});

export type LockPayload = z.infer<typeof LockPayloadSchema>;

export function generateNonce(): string {
  return randomBytes(8).toString("hex");
}

export function buildLockPayload(pid: number, nonce?: string): LockPayload {
  return {
    version: 1,
    pid,
    hostname: hostname(),
    acquired_at: new Date().toISOString(),
    nonce: nonce ?? generateNonce(),
  };
}

export type ParsedLock =
  | { kind: "modern"; data: LockPayload }
  | { kind: "legacy"; pid: number }
  /** Holder is still writing the lock file after O_EXCL create. */
  | { kind: "empty" }
  | { kind: "corrupt" };

export function parseLockContent(raw: string): ParsedLock {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "empty" };
  try {
    const j: unknown = JSON.parse(trimmed);
    const parsed = LockPayloadSchema.safeParse(j);
    if (parsed.success) return { kind: "modern", data: parsed.data };
  } catch {
    /* try legacy */
  }
  if (/^\d+$/.test(trimmed)) return { kind: "legacy", pid: Number(trimmed) };
  return { kind: "corrupt" };
}

/**
 * Probe PID liveness without actually signaling the process.
 *
 * POSIX: `kill(pid, 0)` returns:
 *   - success → process exists and we're allowed to signal it (alive).
 *   - EPERM   → process exists but we lack signal permission (alive).
 *   - ESRCH   → no such process (dead).
 *   - EINVAL  → bad signal (signal 0 should not trigger this).
 *
 * Sandboxes (Linux seccomp, Cursor agent sandbox, bubblewrap) and stricter
 * LSM policies can surface EACCES here even for PIDs we spawned ourselves.
 * Treating EACCES as "dead" would let another holder steal a live lock,
 * which is exactly the TOCTOU hole file-lock is supposed to close.
 *
 * Rule: ONLY ESRCH proves the process is dead. Anything else means "cannot
 * confirm death" — treat as alive so the lock is preserved. This is the
 * safer side of the non-deterministic fail mode.
 */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // Only ESRCH proves the process is gone. Everything else (EPERM from a
    // different-uid process, EACCES from a seccomp-filtered syscall, or any
    // other error we did not anticipate) must be treated as "still alive" so
    // we never steal a lock we cannot prove is stale.
    return code !== "ESRCH";
  }
}
