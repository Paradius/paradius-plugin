import { spawn } from "node:child_process";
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

export function resolveDevRepo(env: NodeJS.ProcessEnv = process.env): DevRepoConfig {
  return {
    path: env.PARADIUS_DEV_REPO ?? path.join(os.homedir(), ".paradius", "dev-repo"),
    upstream: env.PARADIUS_UPSTREAM_URL ?? DEFAULT_UPSTREAM,
  };
}

export async function ensureDevRepo(
  cfg: DevRepoConfig,
  options?: { runGit?: GitSpawnFn },
): Promise<{
  action: "cloned" | "pulled" | "existed" | "existed-stale";
  stderr?: string;
}> {
  const runGit = options?.runGit ?? runGitCommand;
  const exists = await pathExists(cfg.path);
  if (!exists) {
    await runGit(["clone", cfg.upstream, cfg.path]);
    return { action: "cloned" };
  }
  const isRepo = await pathExists(path.join(cfg.path, ".git"));
  if (!isRepo) throw new Error(`${cfg.path} exists but is not a git repo`);
  try {
    await runGit(["-C", cfg.path, "pull", "--ff-only", "origin", "main"]);
    return { action: "pulled" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { action: "existed-stale", stderr: msg };
  }
}
