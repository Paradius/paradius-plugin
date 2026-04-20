import { mkdir, open, unlink } from "node:fs/promises";
import { dirname } from "node:path";

export interface FileLockOptions {
  retryMs?: number;
  maxAttempts?: number;
}

/**
 * Exclusive lock via `O_CREAT | O_EXCL` on `<filePath>.lock`.
 * Retries when another holder has the lock (`EEXIST`).
 */
export async function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T>,
  opts: FileLockOptions = {},
): Promise<T> {
  const lockFile = `${filePath}.lock`;
  const retryMs = opts.retryMs ?? 50;
  const maxAttempts = opts.maxAttempts ?? 5;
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
