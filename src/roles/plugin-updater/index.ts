import {
  type DevRepoConfig,
  type GitReadFn,
  type GitSpawnFn,
  ensureDevRepo,
  readGitOutput,
  resolveDevRepo,
  runGitCommand,
} from "../../lib/plugin-repo.js";
import {
  type PnpmScript,
  type StepResult,
  runPnpmScript,
  stepFinalizeSuccess,
  stepStashDropOwn,
  stepStashPush,
  stepValidate,
} from "./steps.js";

export type { StepResult, PnpmScript } from "./steps.js";
export type { DevRepoConfig } from "../../lib/plugin-repo.js";
export {
  stepStashPush,
  stepStashDropOwn,
  stepValidate,
  stepFinalizeSuccess,
  runPnpmScript,
} from "./steps.js";
export { ensureDevRepo, resolveDevRepo } from "../../lib/plugin-repo.js";

export interface PluginUpdaterLifecycleInput {
  sessionId: string;
  dispatchId: string;
  env?: NodeJS.ProcessEnv;
  /** Optional work step (e.g. file writes) before validation. */
  work?: () => Promise<StepResult>;
  runGit?: GitSpawnFn;
  readOutput?: GitReadFn;
  stashList?: (repoPath: string) => Promise<string>;
  pnpm?: (script: PnpmScript) => Promise<StepResult>;
  /** Lines under `Changes:` in the commit message. */
  changeLines?: string[];
  /** Override HEAD resolution (e.g. tests); default uses `git rev-parse`. */
  readHeadSha?: (repoPath: string) => Promise<string>;
}

function buildCommitMessage(cfg: DevRepoConfig, input: PluginUpdaterLifecycleInput): string {
  const lines = input.changeLines?.length ? input.changeLines : ["automated plugin-updater change"];
  return [
    "chore: plugin-updater",
    "",
    "Changes:",
    ...lines.map((l) => `- ${l}`),
    "",
    "Validated: test, build, doctor green.",
    `Dispatched by: paradius plugin-updater ${input.sessionId}/${input.dispatchId}`,
  ].join("\n");
}

/**
 * Coordinator lifecycle for modifying `$PARADIUS_DEV_REPO`: pull/clone, stash,
 * optional work, validate (pnpm test/build/doctor), then commit + push on success.
 * On validation or work failure, stash is left in place (no pop).
 */
export async function runPluginUpdaterLifecycle(
  input: PluginUpdaterLifecycleInput,
): Promise<{ ok: boolean; message: string }> {
  const cfg = resolveDevRepo(input.env);
  const runGit = input.runGit ?? runGitCommand;
  const readOutput = input.readOutput ?? readGitOutput;
  const stashList = input.stashList ?? ((p: string) => readGitOutput(["-C", p, "stash", "list"]));
  const pnpm = input.pnpm ?? ((s: PnpmScript) => runPnpmScript(cfg.path, s));

  let ensure: Awaited<ReturnType<typeof ensureDevRepo>>;
  try {
    ensure = await ensureDevRepo(cfg, { runGit, readOutput });
  } catch (e) {
    const err = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      message: `Failed at step ensureDevRepo. ${err}\nRecovery: fix network/path, then retry.`,
    };
  }
  if (ensure.action === "existed-stale" || ensure.action === "existed-stale-stash-kept") {
    const stashHint = ensure.stashRef
      ? ` Your local changes are preserved in stash "${ensure.stashRef}" at ${cfg.path}; recover with \`git -C ${cfg.path} stash list\` and \`git stash pop\`.`
      : ` Inspect ${cfg.path}; fix remote/auth; retry.`;
    return {
      ok: false,
      message: `Failed at step ensureDevRepo. Pull failed: ${ensure.stderr ?? "unknown"}.${stashHint}`,
    };
  }

  const stashResult = await stepStashPush(
    cfg,
    input.sessionId,
    input.dispatchId,
    runGit,
    stashList,
  );
  if (!stashResult.ok) {
    return {
      ok: false,
      message: `Failed at step stash. ${stashResult.error ?? stashResult.output}`,
    };
  }

  if (input.work) {
    const w = await input.work();
    if (!w.ok) {
      return {
        ok: false,
        message: `Failed at step work. ${w.error ?? w.output}\nRecovery: check \`git -C ${cfg.path} stash list\` and resolve manually.`,
      };
    }
  }

  const val = await stepValidate(cfg.path, pnpm);
  if (!val.ok) {
    return {
      ok: false,
      message: `Failed at step validate. ${val.error ?? val.output}\nRecovery: stash remains; check \`git -C ${cfg.path} stash list\`.`,
    };
  }

  const commitMsg = buildCommitMessage(cfg, input);
  try {
    await stepFinalizeSuccess(cfg, runGit, commitMsg);
  } catch (e) {
    const err = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      message: `Failed at step finalize (commit/push). ${err}\nRecovery: inspect ${cfg.path} working tree and remotes.`,
    };
  }

  let sha = "unknown";
  try {
    sha = input.readHeadSha
      ? (await input.readHeadSha(cfg.path)).trim()
      : (await readGitOutput(["-C", cfg.path, "rev-parse", "HEAD"])).trim();
  } catch {
    // still report success for push path
  }

  await stepStashDropOwn(cfg, input.sessionId, input.dispatchId, runGit, stashList);

  return {
    ok: true,
    message: `Ready to promote. SHA ${sha} pushed to origin/main.\nClient action: run \`cd $PARADIUS_DEV_REPO && pnpm paradius-install\` in terminal.`,
  };
}
