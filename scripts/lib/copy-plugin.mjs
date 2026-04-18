import { chmod, cp, mkdir, readdir, rm, stat, unlink } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";

export const EXCLUDE_DIRS = new Set([
  "node_modules",
  ".git",
  "src",
  "tests",
  "scripts",
  ".cursor-session",
]);

export const EXCLUDE_FILES = new Set([
  ".gitignore",
  "tsconfig.json",
  "biome.json",
  ".editorconfig",
]);

/**
 * @param {string} rel
 * @returns {boolean}
 */
function isMirrorExcluded(rel) {
  for (const ex of EXCLUDE_DIRS) {
    if (ex.includes("/")) {
      const pref = ex.split("/").join(sep);
      if (rel === pref || rel.startsWith(`${pref}${sep}`)) return true;
    } else {
      const parts = rel.split(sep).filter((p) => p.length > 0);
      if (parts.includes(ex)) return true;
    }
  }
  return false;
}

/**
 * @param {string} rel
 * @returns {boolean}
 */
function isRootExcludedFile(rel) {
  const dir = dirname(rel);
  const atRoot = dir === "." || dir === "";
  return atRoot && EXCLUDE_FILES.has(basename(rel));
}

/**
 * @param {string} sourceDir
 * @param {string} rel
 * @returns {Promise<boolean>}
 */
async function isAllowedInMirror(sourceDir, rel) {
  if (isMirrorExcluded(rel) || isRootExcludedFile(rel)) return false;
  try {
    await stat(join(sourceDir, rel));
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} sourceDir
 * @param {string} src
 * @returns {boolean}
 */
function filterCopyEntry(sourceDir, src) {
  const rel = relative(sourceDir, src);
  if (rel === "" || rel === ".") return true;
  if (isMirrorExcluded(rel)) return false;
  if (isRootExcludedFile(rel)) return false;
  return true;
}

/**
 * @param {string} dir
 * @returns {AsyncGenerator<string>}
 */
async function* walkFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      yield* walkFiles(full);
    } else if (ent.isFile()) {
      yield full;
    }
  }
}

/**
 * @param {string} root
 * @returns {Promise<void>}
 */
async function removeEmptyDirs(root) {
  /** @type {string[]} */
  const dirs = [];
  async function collect(d) {
    const entries = await readdir(d, { withFileTypes: true });
    for (const e of entries) {
      if (e.isDirectory()) {
        await collect(join(d, e.name));
      }
    }
    dirs.push(d);
  }
  await collect(root);
  dirs.sort((a, b) => b.length - a.length);
  for (const d of dirs) {
    if (d === root) continue;
    const left = await readdir(d);
    if (left.length === 0) {
      await rm(d, { recursive: false });
    }
  }
}

/**
 * Copy the plugin source tree into `destDir`, mirroring (overwrite + orphan cleanup).
 *
 * @param {{ sourceDir: string, destDir: string, onFile?: (arg: { relativePath: string, action: 'copied' | 'removed' }) => void }} args
 * @returns {Promise<{ copied: number, removed: number, durationMs: number }>}
 */
export async function copyPlugin({ sourceDir, destDir, onFile }) {
  const started = Date.now();
  let removed = 0;

  const resolvedSource = join(sourceDir);
  const resolvedDest = join(destDir);

  await mkdir(resolvedDest, { recursive: true });

  // `dereference: true` resolves repo-internal symlinks (e.g. CLAUDE.md → AGENTS.md).
  // Trade-off: the installed mirror holds two physical files where source has one symlink;
  // acceptable because `fs.cp` otherwise throws EINVAL when the same symlink is re-copied
  // onto itself on idempotent runs.
  await cp(resolvedSource, resolvedDest, {
    recursive: true,
    force: true,
    errorOnExist: false,
    dereference: true,
    filter: (src) => filterCopyEntry(resolvedSource, src),
  });

  for await (const fileAbs of walkFiles(resolvedDest)) {
    const rel = relative(resolvedDest, fileAbs);
    const allowed = await isAllowedInMirror(resolvedSource, rel);
    if (!allowed) {
      await unlink(fileAbs);
      removed += 1;
      onFile?.({ relativePath: rel, action: "removed" });
    }
  }

  await removeEmptyDirs(resolvedDest);

  // `mirrored` is the count of files written from source to dest this run.
  // `fs.cp(force:true)` rewrites every matched file unconditionally, so the
  // post-cleanup source walk is the exact count of writes — no double walk of dest.
  let mirrored = 0;
  for await (const fileAbs of walkFiles(resolvedSource)) {
    const rel = relative(resolvedSource, fileAbs);
    if (isMirrorExcluded(rel) || isRootExcludedFile(rel)) continue;
    mirrored += 1;
    onFile?.({ relativePath: rel, action: "copied" });
  }

  return { copied: mirrored, removed, durationMs: Date.now() - started };
}

/**
 * Apply POSIX exec bits to every `.mjs` file under `destDir/dist` (recursive). No-op on Windows.
 *
 * @param {string} destDir
 * @returns {Promise<void>}
 */
export async function setExecutableBits(destDir) {
  if (process.platform === "win32") return;
  const distRoot = join(destDir, "dist");
  try {
    await stat(distRoot);
  } catch {
    return;
  }
  for await (const fileAbs of walkFiles(distRoot)) {
    if (!fileAbs.endsWith(".mjs")) continue;
    await chmod(fileAbs, 0o755);
  }
}
