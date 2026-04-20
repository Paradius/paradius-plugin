import { spawn } from "node:child_process";
import type { DevRepoConfig } from "../../lib/plugin-repo.js";
import type { GitSpawnFn } from "../../lib/plugin-repo.js";

export interface StepResult {
  ok: boolean;
  output: string;
  error?: string;
}

const STASH_MARKER = "paradius-updater:";

export type PnpmScript = "test" | "build" | "paradius-doctor";

/** Default: `pnpm -C <repo> <script>`. */
export async function runPnpmScript(repoPath: string, script: PnpmScript): Promise<StepResult> {
  const { code, out } = await new Promise<{ code: number; out: string }>((resolve, reject) => {
    const child = spawn("pnpm", ["-C", repoPath, script], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout?.on("data", (c: Buffer | string) => {
      out += c.toString();
    });
    child.stderr?.on("data", (c: Buffer | string) => {
      out += c.toString();
    });
    child.on("error", reject);
    child.on("close", (c) => resolve({ code: c ?? 1, out }));
  });
  if (code === 0) return { ok: true, output: out };
  return { ok: false, output: out, error: `pnpm ${script} exited with code ${code}` };
}

/** Idempotent stash: skips if a stash entry already references this session/dispatch. */
export async function stepStashPush(
  cfg: DevRepoConfig,
  sessionId: string,
  dispatchId: string,
  runGit: GitSpawnFn,
  stashList: (repoPath: string) => Promise<string>,
): Promise<StepResult> {
  const label = `${STASH_MARKER}${sessionId}:${dispatchId}`;
  const listed = await stashList(cfg.path);
  if (listed.includes(label)) {
    return {
      ok: true,
      output: `stash marker already present (${label}); skipped duplicate push`,
    };
  }
  await runGit(["-C", cfg.path, "stash", "push", "-u", "-m", label]);
  return { ok: true, output: `stash created: ${label}` };
}

export async function stepValidate(
  repoPath: string,
  pnpm: (script: PnpmScript) => Promise<StepResult>,
): Promise<StepResult> {
  const scripts: PnpmScript[] = ["test", "build", "paradius-doctor"];
  for (const script of scripts) {
    const r = await pnpm(script);
    if (!r.ok) {
      return {
        ok: false,
        output: r.output,
        error: r.error ?? `validation failed at pnpm ${script}`,
      };
    }
  }
  return { ok: true, output: "pnpm test, build, paradius-doctor all passed" };
}

export async function stepFinalizeSuccess(
  cfg: DevRepoConfig,
  runGit: GitSpawnFn,
  commitMessage: string,
): Promise<StepResult> {
  await runGit(["-C", cfg.path, "stash", "pop"]);
  await runGit(["-C", cfg.path, "add", "-A"]);
  await runGit(["-C", cfg.path, "commit", "-m", commitMessage]);
  await runGit(["-C", cfg.path, "push", "origin", "main"]);
  return { ok: true, output: "stash popped, committed, pushed to origin/main" };
}
