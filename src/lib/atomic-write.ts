import { randomBytes } from "node:crypto";
import { mkdir, open, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { fsyncDir } from "./fsync-helper.js";

export { type FileLockOptions, withFileLock } from "./file-lock.js";

type FsyncHook = ((kind: "tmp" | "dir", path: string) => Promise<void>) | null;
let hook: FsyncHook = null;

/** For tests only. */
export function __setFsyncHook(h: FsyncHook): void {
  hook = h;
}

/** Write `data` to `path` via a temp file + rename (atomic on same filesystem). */
export async function atomicWrite(path: string, data: string | Buffer): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  const fh = await open(tmp, "w");
  try {
    await fh.writeFile(data);
    await fh.sync();
    if (hook) await hook("tmp", tmp);
  } finally {
    await fh.close();
  }
  await rename(tmp, path);
  await fsyncDir(dir);
  if (hook) await hook("dir", dir);
}
