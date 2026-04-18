import { access, readFile } from "node:fs/promises";

/** Non-throwing existence check. Returns false on ENOENT, EACCES, or any other error. */
export async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the first line of a text file, trimmed. Returns null if the file cannot
 * be read for any reason. Caller decides what a null means (e.g. fall back to default).
 */
export async function readFirstLine(p: string): Promise<string | null> {
  try {
    const contents = await readFile(p, "utf8");
    return contents.split(/\r?\n/, 1)[0]?.trim() ?? "";
  } catch {
    return null;
  }
}
