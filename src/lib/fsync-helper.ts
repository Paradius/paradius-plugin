import { open } from "node:fs/promises";

/**
 * Parent-dir fsync. Best-effort: directory sync may fail on some platforms;
 * callers should swallow errors.
 */
export async function fsyncDir(dir: string): Promise<void> {
  try {
    const fh = await open(dir, "r");
    try {
      await fh.sync();
    } finally {
      await fh.close();
    }
  } catch {
    /* best-effort */
  }
}
