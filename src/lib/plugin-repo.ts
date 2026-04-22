import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathExists } from "./fs-utils.js";

export interface DevRepoConfig {
  path: string;
  upstream: string;
}

export const DEFAULT_UPSTREAM = "git@github.com:Paradius/paradius-plugin.git";

/** Runs `git` with the given args; rejects on non-zero exit. */
export type GitSpawnFn = (args: string[]) => Promise<void>;
/** Runs `git` and resolves with stdout on success. */
export type GitReadFn = (args: string[]) => Promise<string>;

export async function runGitCommand(args: string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn("git", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `git exited with code ${code}`));
    });
  });
}

/** Runs `git` and returns stdout on success. */
export async function readGitOutput(args: string[]): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const child = spawn("git", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr.trim() || `git exited with code ${code}`));
    });
  });
}

/**
 * Detect a workspace-local checkout of the paradius plugin. Returns the
 * absolute path if `<workspaceRoot>/paradius-cursor-plugin/` is a git repo
 * whose `package.json` identifies it as `paradius-cursor-plugin`, otherwise
 * `null`. Sync on purpose: `resolveDevRepo` is called from sync consumers.
 */
export function detectWorkspaceCheckout(workspaceRoot: string): string | null {
  if (!workspaceRoot) return null;
  const candidate = path.join(workspaceRoot, "paradius-cursor-plugin");
  if (!existsSync(path.join(candidate, ".git"))) return null;
  const pkgPath = path.join(candidate, "package.json");
  if (!existsSync(pkgPath)) return null;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: unknown };
    if (pkg?.name === "paradius-cursor-plugin") return candidate;
  } catch {
    // Malformed package.json: treat as not-a-plugin-checkout.
  }
  return null;
}

/**
 * Resolution order for the dev-repo path:
 *   1. `PARADIUS_DEV_REPO` (explicit opt-in)
 *   2. Auto-detected workspace checkout via `PARADIUS_CWD`
 *   3. `~/.paradius/dev-repo` (default; requires network access to clone)
 */
export function resolveDevRepo(env: NodeJS.ProcessEnv = process.env): DevRepoConfig {
  let repoPath = env.PARADIUS_DEV_REPO;
  if (!repoPath && env.PARADIUS_CWD) {
    const detected = detectWorkspaceCheckout(env.PARADIUS_CWD);
    if (detected) repoPath = detected;
  }
  repoPath ??= path.join(os.homedir(), ".paradius", "dev-repo");
  return {
    path: repoPath,
    upstream: env.PARADIUS_UPSTREAM_URL ?? DEFAULT_UPSTREAM,
  };
}

export type EnsureDevRepoAction =
  | "cloned"
  | "pulled"
  | "pulled-with-stash"
  | "existed"
  | "existed-stale"
  | "existed-stale-stash-kept";

export interface EnsureDevRepoResult {
  action: EnsureDevRepoAction;
  stderr?: string;
  /** Stash message label when changes were auto-stashed and left behind. */
  stashRef?: string;
}

/**
 * Bring the dev-repo to a clean state synced with origin/main. If the worktree
 * is dirty when we arrive, changes are stashed under a `paradius-auto:pre-pull`
 * label, the pull runs, and the stash is popped. On pop failure (conflict), the
 * stash is preserved and the caller gets `existed-stale-stash-kept` with the
 * label so the user can recover via `git stash list` / `git stash pop`.
 */
export async function ensureDevRepo(
  cfg: DevRepoConfig,
  options?: { runGit?: GitSpawnFn; readOutput?: GitReadFn },
): Promise<EnsureDevRepoResult> {
  const runGit = options?.runGit ?? runGitCommand;
  const readOutput = options?.readOutput ?? readGitOutput;

  const exists = await pathExists(cfg.path);
  if (!exists) {
    await runGit(["clone", cfg.upstream, cfg.path]);
    return { action: "cloned" };
  }
  const isRepo = await pathExists(path.join(cfg.path, ".git"));
  if (!isRepo) throw new Error(`${cfg.path} exists but is not a git repo`);

  let stashLabel: string | null = null;
  try {
    const statusOut = await readOutput(["-C", cfg.path, "status", "--porcelain"]);
    if (statusOut.trim().length > 0) {
      stashLabel = `paradius-auto:pre-pull:${Date.now()}`;
      await runGit(["-C", cfg.path, "stash", "push", "-u", "-m", stashLabel]);
    }
  } catch {
    // Couldn't read status or stash — proceed to pull; if it fails, we'll
    // surface a plain existed-stale rather than fabricate a stash ref.
    stashLabel = null;
  }

  try {
    await runGit(["-C", cfg.path, "pull", "--ff-only", "origin", "main"]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (stashLabel) {
      return { action: "existed-stale-stash-kept", stderr: msg, stashRef: stashLabel };
    }
    return { action: "existed-stale", stderr: msg };
  }

  if (stashLabel) {
    try {
      await runGit(["-C", cfg.path, "stash", "pop"]);
      return { action: "pulled-with-stash" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        action: "existed-stale-stash-kept",
        stderr: `pull succeeded but stash pop failed: ${msg}`,
        stashRef: stashLabel,
      };
    }
  }
  return { action: "pulled" };
}
