import { randomBytes } from "node:crypto";
import { mkdir, open, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Write `data` to `path` via a temp file + rename (atomic on same filesystem). */
export async function atomicWrite(path: string, data: string | Buffer): Promise<void> {
  const tmp = `${path}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

export interface LockOptions {
  retryMs?: number;
  maxAttempts?: number;
}

/**
 * Exclusive lock via `O_CREAT | O_EXCL` lock file. Caller must keep `fn` short.
 * Retries when another holder has the lock (`EEXIST`).
 */
export async function withFileLock<T>(
  lockFile: string,
  fn: () => Promise<T>,
  opts: LockOptions = {},
): Promise<T> {
  const retryMs = opts.retryMs ?? 20;
  const maxAttempts = opts.maxAttempts ?? 200;
  for (let i = 0; i < maxAttempts; i += 1) {
    await mkdir(dirname(lockFile), { recursive: true });
    try {
      const fh = await open(lockFile, "wx");
      try {
        await fh.writeFile(String(process.pid));
      } finally {
        await fh.close();
      }
      try {
        return await fn();
      } finally {
        await unlink(lockFile).catch(() => {});
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      await new Promise<void>((resolve) => {
        setTimeout(resolve, retryMs);
      });
    }
  }
  throw new Error(
    `withFileLock: could not acquire ${lockFile} after ${String(maxAttempts)} attempts`,
  );
}
