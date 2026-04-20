import { randomBytes } from "node:crypto";
import type { Stats } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "./atomic-write.js";
import { withFileLock } from "./file-lock.js";

const MANIFEST_LOCK_OPTS = { maxAttempts: 200, retryMs: 20 };

export interface SaveArgs {
  sessionId: string;
  desc: string;
  buffer: Buffer;
  ext: string;
  cwd?: string;
}

export interface ManifestEntry {
  n: number;
  file: string;
  desc: string;
  ts: string;
  size: number;
}

export interface Manifest {
  entries: ManifestEntry[];
}

export interface Saved {
  absolutePath: string;
  relativePath: string;
  manifestEntry: ManifestEntry;
}

function workspaceRoot(cwd?: string): string {
  return cwd ?? process.env.PARADIUS_CWD ?? process.cwd();
}

function attachmentsSessionDir(sessionId: string, cwd?: string): string {
  return join(workspaceRoot(cwd), ".cursor-session", "attachments", sessionId);
}

function slugify(s: string): string {
  const slug = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "attachment";
}

async function readManifest(manifestPath: string): Promise<Manifest> {
  try {
    const raw = await readFile(manifestPath, "utf8");
    const parsed = JSON.parse(raw) as { entries?: ManifestEntry[] };
    return { entries: Array.isArray(parsed.entries) ? parsed.entries : [] };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return { entries: [] };
    }
    throw err;
  }
}

/** Detect image extension from magic bytes. Supports PNG, JPEG, WEBP, GIF. */
export function detectImageExtension(buffer: Buffer): string {
  if (buffer.length < 12) {
    throw new Error("paradius-attach: input too small to detect image type");
  }
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return "png";
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpg";
  }
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39)
  ) {
    return "gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  throw new Error("paradius-attach: unsupported image format (expected PNG, JPEG, WEBP, or GIF)");
}

export async function saveAttachment(args: SaveArgs): Promise<Saved> {
  const dir = attachmentsSessionDir(args.sessionId, args.cwd);
  await mkdir(dir, { recursive: true });
  const manifestPath = join(dir, "manifest.json");

  return withFileLock(
    manifestPath,
    async () => {
      const manifest = await readManifest(manifestPath);
      const n = manifest.entries.length + 1;
      const slug = slugify(args.desc).slice(0, 40);
      const filename = `${String(n).padStart(3, "0")}-${slug}.${args.ext}`;
      const absolute = join(dir, filename);
      const tmpFile = `${absolute}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
      await writeFile(tmpFile, args.buffer);
      await rename(tmpFile, absolute);

      manifest.entries.push({
        n,
        file: filename,
        desc: args.desc,
        ts: new Date().toISOString(),
        size: args.buffer.length,
      });
      const manifestBody = `${JSON.stringify(manifest, null, 2)}\n`;
      await atomicWrite(manifestPath, manifestBody);
      const last = manifest.entries[manifest.entries.length - 1];
      if (!last) {
        throw new Error("paradius-attach: manifest entry missing after save");
      }
      return {
        absolutePath: absolute,
        relativePath: join(".cursor-session/attachments", args.sessionId, filename),
        manifestEntry: last,
      };
    },
    MANIFEST_LOCK_OPTS,
  );
}

export interface PurgeOpts {
  cwd: string;
  maxAgeDays: number;
  maxSessions: number;
  /** Never delete this session's attachment folder (race with active attach). */
  currentSessionId?: string;
}

/** Purge old attachment session folders under `.cursor-session/attachments/`. */
export async function purgeOld(opts: PurgeOpts): Promise<string[]> {
  const root = join(opts.cwd, ".cursor-session", "attachments");
  let names: string[];
  try {
    names = await readdir(root);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }

  const removed: string[] = [];
  const maxAgeMs = opts.maxAgeDays * 24 * 60 * 60 * 1000;
  const now = Date.now();

  type Entry = { id: string; mtimeMs: number };
  const oldSessions: Entry[] = [];

  for (const name of names) {
    if (name === opts.currentSessionId) continue;
    const dir = join(root, name);
    let st: Stats;
    try {
      st = await stat(dir);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    const age = now - st.mtimeMs;
    if (age > maxAgeMs) {
      oldSessions.push({ id: name, mtimeMs: st.mtimeMs });
    }
  }

  oldSessions.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const toRemove = oldSessions.slice(opts.maxSessions);

  for (const { id } of toRemove) {
    const dir = join(root, id);
    await rm(dir, { recursive: true, force: true });
    removed.push(id);
  }

  return removed;
}

/** Test helper: set directory mtime. */
export async function setDirMtime(dir: string, mtime: Date): Promise<void> {
  await utimes(dir, mtime, mtime);
}
