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
 * Recursively nuke any directory whose name matches an `EXCLUDE_DIRS` entry.
 * Needed because hooks running with the wrong cwd (Bug 11) can drop `.cursor-session/`,
 * `node_modules/`, etc. *inside* the install destination. The orphan-file loop relies
 * on `unlink`, which trips with `EISDIR` on non-empty directories, so we remove those
 * up front with `rm({ recursive: true })`.
 *
 * @param {string} root
 * @returns {Promise<number>}
 */
async function purgeExcludedDirs(root) {
  let count = 0;
  async function walk(d) {
    /** @type {import('node:fs').Dirent[]} */
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const full = join(d, ent.name);
      if (EXCLUDE_DIRS.has(ent.name)) {
        await rm(full, { recursive: true, force: true });
        count += 1;
        continue;
      }
      await walk(full);
    }
  }
  await walk(root);
  return count;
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
  // Sort by path length descending so children are removed before their parents.
  dirs.sort((a, b) => b.length - a.length);
  for (const d of dirs) {
    if (d === root) continue;
    const left = await readdir(d);
    if (left.length === 0) {
      // Use rm({recursive:true}) instead of {recursive:false}. On Node 22 the
      // non-recursive path delegates to unlink(), which returns EISDIR on any
      // directory — even empty ones (see lib/internal/fs/rimraf.js). Passing
      // recursive:true + force:true handles both empty-dir and
      // removed-in-the-meantime cases.
      await rm(d, { recursive: true, force: true });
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

  const purgedDirs = await purgeExcludedDirs(resolvedDest);
  if (purgedDirs > 0) {
    removed += purgedDirs;
  }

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
      try {
        await unlink(fileAbs);
      } catch (err) {
        if (err && /** @type {NodeJS.ErrnoException} */ (err).code === "EISDIR") {
          await rm(fileAbs, { recursive: true, force: true });
        } else {
          throw err;
        }
      }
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
