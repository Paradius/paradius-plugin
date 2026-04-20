import { closeSync, openSync, writeSync } from "node:fs";
import { mkdir, readFile, stat, unlink } from "node:fs/promises";
import { hostname } from "node:os";
import { dirname } from "node:path";
import {
  buildLockPayload,
  generateNonce,
  isProcessAlive,
  parseLockContent,
} from "./file-lock-payload.js";

export interface FileLockOptions {
  retryMs?: number;
  maxAttempts?: number;
  /**
   * Safety TTL for lock files whose holder cannot be proven live on this host.
   * Live PIDs on the same host are NEVER broken, regardless of this value.
   * Applies to: different-host locks, corrupt payloads, and legacy-format fallback.
   * Default: 10 minutes (P0-2). Long enough to cover multi-minute planner
   * dispatches and still recover from true crashes within one retry budget.
   */
  staleAfterMs?: number;
}

const DEFAULT_STALE_AFTER_MS = 600_000;

async function lockFileMtimeStale(lockPath: string, staleAfterMs: number): Promise<boolean> {
  try {
    const st = await stat(lockPath);
    return Date.now() - st.mtimeMs > staleAfterMs;
  } catch {
    return false;
  }
}

export async function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T>,
  opts: FileLockOptions = {},
): Promise<T> {
  const lockFile = `${filePath}.lock`;
  const retryMs = opts.retryMs ?? 50;
  const maxAttempts = opts.maxAttempts ?? 5;
  const staleAfterMs = opts.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;
  const host = hostname();

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await mkdir(dirname(lockFile), { recursive: true });
    try {
      const fd = openSync(lockFile, "wx");
      const ownedNonce = generateNonce();
      try {
        const buf = Buffer.from(JSON.stringify(buildLockPayload(process.pid, ownedNonce)));
        writeSync(fd, buf);
      } finally {
        closeSync(fd);
      }
      try {
        return await fn();
      } finally {
        await releaseIfOwned(lockFile, ownedNonce);
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        continue;
      }
      if (code !== "EEXIST") throw err;

      let shouldBreak = false;
      try {
        const raw = await readFile(lockFile, "utf8");
        const parsed = parseLockContent(raw);
        if (parsed.kind === "empty") {
          // Holder just created the file and is about to write payload. Retry.
          shouldBreak = false;
        } else if (parsed.kind === "corrupt") {
          // Unknown holder identity. Fall back to mtime safety TTL.
          shouldBreak = await lockFileMtimeStale(lockFile, staleAfterMs);
        } else if (parsed.kind === "legacy") {
          // Bare-PID payload: we know the pid but not the host. Treat as same-host.
          shouldBreak = !isProcessAlive(parsed.pid);
        } else {
          const p = parsed.data;
          const sameHost = p.hostname === host;
          if (sameHost) {
            // Live PID on same host ALWAYS wins, regardless of age. Only break
            // when we can prove the holder is dead. Stale is defined by PID
            // death, not by clock age, so we don't depend on acquired_at here.
            shouldBreak = !isProcessAlive(p.pid);
          } else {
            // Foreign host (orphaned worktree / NFS). We can't probe the PID,
            // so gate on the safety TTL to avoid stealing in-flight work.
            const ageMs = Date.now() - Date.parse(p.acquired_at);
            shouldBreak = Number.isFinite(ageMs) && ageMs > staleAfterMs;
          }
        }
      } catch (readErr) {
        if ((readErr as NodeJS.ErrnoException).code === "ENOENT") {
          shouldBreak = false;
        } else {
          shouldBreak = await lockFileMtimeStale(lockFile, staleAfterMs);
        }
      }

      if (shouldBreak) {
        await unlink(lockFile).catch(() => {});
        continue;
      }

      await new Promise<void>((resolve) => {
        setTimeout(resolve, retryMs);
      });
    }
  }
  throw new Error(
    `withFileLock: could not acquire ${lockFile} after ${String(maxAttempts)} attempts`,
  );
}

/**
 * Release the lock only if the on-disk payload still matches what we wrote.
 * Guards against the case where a stealer replaced the lock while we were
 * running `fn()`; unlinking would otherwise wipe the new holder's file.
 */
async function releaseIfOwned(lockFile: string, ownedNonce: string): Promise<void> {
  try {
    const raw = await readFile(lockFile, "utf8");
    const parsed = parseLockContent(raw);
    if (parsed.kind !== "modern") {
      // Legacy / corrupt / empty payloads lack a nonce — treat as alien.
      return;
    }
    if (parsed.data.pid !== process.pid || parsed.data.nonce !== ownedNonce) {
      return;
    }
    await unlink(lockFile).catch(() => {});
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    // On any other read error, be conservative and leave the file alone.
  }
}
