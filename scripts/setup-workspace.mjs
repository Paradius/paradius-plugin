#!/usr/bin/env node
import { constants as fsConstants } from "node:fs";
import { access, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const GITIGNORE_ENTRY = ".cursor/docs/paradius/";
const SIMPL_MARKER_RE = /group\s*=\s*"com\.simplautomation"|com\.simplautomation:simpl-/;
const FLUTTER_BLOCK_RE = /^flutter:\s*$/m;
const MODULE_SCAN_DEPTH = 3;
const MODULE_SCAN_IGNORE = new Set([
  "node_modules",
  ".gradle",
  "build",
  "out",
  ".git",
  ".idea",
  "dist",
]);

/**
 * @param {string} p
 */
async function pathExists(p) {
  try {
    await access(p, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} cwd
 * @returns {Promise<boolean>}
 */
async function hasGradleRootSignal(cwd) {
  const names = ["settings.gradle.kts", "settings.gradle", "build.gradle.kts", "build.gradle"];
  for (const n of names) {
    if (await pathExists(join(cwd, n))) return true;
  }
  return false;
}

/**
 * @param {string} cwd
 * @param {number} depth
 * @returns {AsyncGenerator<string>}
 */
async function* streamBuildGradleFiles(cwd, depth = 0) {
  if (depth > MODULE_SCAN_DEPTH) return;
  let entries;
  try {
    entries = await readdir(cwd, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const p = join(cwd, entry.name);
    if (entry.isDirectory()) {
      if (MODULE_SCAN_IGNORE.has(entry.name) || entry.name.startsWith(".")) continue;
      yield* streamBuildGradleFiles(p, depth + 1);
    } else if (entry.isFile()) {
      if (entry.name === "build.gradle.kts" || entry.name === "build.gradle") {
        yield p;
      }
    }
  }
}

/**
 * @param {string} cwd
 * @returns {Promise<"simpl" | "core">}
 */
async function detectProfile(cwd) {
  const hasSettings =
    (await pathExists(join(cwd, "settings.gradle.kts"))) ||
    (await pathExists(join(cwd, "settings.gradle")));
  const hasRootBuild =
    (await pathExists(join(cwd, "build.gradle.kts"))) ||
    (await pathExists(join(cwd, "build.gradle")));
  if (!hasSettings || !hasRootBuild) return "core";

  for await (const file of streamBuildGradleFiles(cwd)) {
    try {
      const text = await readFile(file, "utf8");
      if (SIMPL_MARKER_RE.test(text)) return "simpl";
    } catch {
      /* ignore */
    }
  }
  return "core";
}

/**
 * @param {string} cwd
 * @returns {Promise<string>}
 */
async function detectTestCommand(cwd) {
  if (await hasGradleRootSignal(cwd)) {
    return "./gradlew test";
  }

  const pubspec = join(cwd, "pubspec.yaml");
  if (await pathExists(pubspec)) {
    try {
      const text = await readFile(pubspec, "utf8");
      if (FLUTTER_BLOCK_RE.test(text)) return "flutter test";
    } catch {
      /* fall through */
    }
    return "dart test";
  }

  const pkgPath = join(cwd, "package.json");
  if (await pathExists(pkgPath)) {
    try {
      const raw = await readFile(pkgPath, "utf8");
      const pkg = JSON.parse(raw);
      if (pkg?.scripts && typeof pkg.scripts === "object" && typeof pkg.scripts.test === "string") {
        return "pnpm test";
      }
    } catch {
      /* ignore */
    }
  }

  if (await pathExists(join(cwd, "Cargo.toml"))) {
    return "cargo test";
  }

  process.stderr.write(
    "[setup-workspace] No strong test signal detected; using pnpm test. Set .paradius-precompletion.json to override.\n",
  );
  return "pnpm test";
}

/**
 * @param {string} content
 */
function gitignoreHasEntry(content) {
  for (const line of content.split("\n")) {
    if (line.trim() === GITIGNORE_ENTRY) return true;
  }
  return false;
}

/**
 * @param {string} workspace
 * @returns {Promise<"written" | "kept existing">}
 */
async function ensureGitignoreEntry(workspace) {
  const gi = join(workspace, ".gitignore");
  if (!(await pathExists(gi))) {
    await writeFile(gi, `${GITIGNORE_ENTRY}\n`, "utf8");
    return "written";
  }
  let content = await readFile(gi, "utf8");
  if (gitignoreHasEntry(content)) {
    return "kept existing";
  }
  if (content.length > 0 && !content.endsWith("\n")) {
    content += "\n";
  }
  await writeFile(gi, `${content}${GITIGNORE_ENTRY}\n`, "utf8");
  return "written";
}

/**
 * @param {string[]} argv
 * @returns {{ workspace: string | null; help: boolean }}
 */
function parseArgs(argv) {
  /** @type {string | null} */
  let workspace = null;
  let help = false;
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      help = true;
      continue;
    }
    if (a === "--workspace") {
      workspace = argv[i + 1] ?? null;
      i += 1;
    }
  }
  return { workspace, help };
}

async function main() {
  const { workspace: wsArg, help } = parseArgs(process.argv);
  if (help) {
    process.stdout.write("Usage: node scripts/setup-workspace.mjs --workspace <path>\n");
    process.exit(0);
  }
  if (!wsArg || !wsArg.trim()) {
    process.stderr.write(
      "[setup-workspace] Missing --workspace. Pass absolute or relative path.\n",
    );
    process.exit(1);
  }
  const workspace = resolve(wsArg.trim());
  try {
    const st = await stat(workspace);
    if (!st.isDirectory()) {
      process.stderr.write(`[setup-workspace] Workspace path is not a directory: ${workspace}\n`);
      process.exit(1);
    }
  } catch {
    process.stderr.write(`[setup-workspace] Workspace path does not exist: ${workspace}\n`);
    process.exit(1);
  }

  const profile = await detectProfile(workspace);
  const profileLabel = profile === "simpl" ? "simpl (detected)" : "core (detected)";
  const testCommand = await detectTestCommand(workspace);

  const prePath = join(workspace, ".paradius-precompletion.json");
  let preStatus;
  if (await pathExists(prePath)) {
    process.stdout.write("  skip .paradius-precompletion.json (already present)\n");
    preStatus = "kept existing";
  } else {
    const body = {
      command: testCommand,
      timeout_ms: 1_800_000,
      required: true,
    };
    await writeFile(prePath, `${JSON.stringify(body, null, 2)}\n`, "utf8");
    preStatus = "written";
  }

  const profilePath = join(workspace, ".paradius-profile");
  let profileStatus;
  if (await pathExists(profilePath)) {
    process.stdout.write("  skip .paradius-profile (already present)\n");
    profileStatus = "kept existing";
  } else {
    await writeFile(profilePath, profile, "utf8");
    profileStatus = "written";
  }

  const giStatus = await ensureGitignoreEntry(workspace);
  if (giStatus === "kept existing") {
    process.stdout.write("  skip .gitignore (entry present)\n");
  } else {
    process.stdout.write("  add .gitignore entry\n");
  }

  const profileWord = profileStatus === "written" ? "written" : "kept existing";
  const preWord = preStatus === "written" ? "written" : "kept existing";
  const giWord = giStatus === "written" ? "updated" : "kept existing";

  process.stdout.write(`
Workspace setup:
  profile                  : ${profileLabel}
  test command             : ${testCommand}
  .paradius-profile         : ${profileWord}
  .paradius-precompletion   : ${preWord}
  .gitignore                : ${giWord}
`);
}

const entryScript = process.argv[1];
const isMain = Boolean(entryScript) && import.meta.url === pathToFileURL(resolve(entryScript)).href;
if (isMain) {
  main().catch((err) => {
    process.stderr.write(
      `[setup-workspace] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
    );
    process.exitCode = 1;
  });
}
