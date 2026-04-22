import {
  type DevRepoConfig,
  type GitReadFn,
  readGitOutput,
  resolveDevRepo,
} from "../../lib/plugin-repo.js";
import { type PnpmScript, type StepResult, runPnpmScript, stepValidate } from "./steps.js";

export type { StepResult, PnpmScript } from "./steps.js";
export type { DevRepoConfig } from "../../lib/plugin-repo.js";
export { stepValidate, runPnpmScript } from "./steps.js";
export { resolveDevRepo } from "../../lib/plugin-repo.js";

export interface PluginUpdaterLifecycleInput {
  sessionId: string;
  dispatchId: string;
  env?: NodeJS.ProcessEnv;
  /** Optional work step (file writes) before validation. */
  work?: () => Promise<StepResult>;
  /** Reader for `git status --porcelain` (defaults to real git). */
  readStatus?: GitReadFn;
  pnpm?: (script: PnpmScript) => Promise<StepResult>;
}

interface DirtySummary {
  changed: number;
  preview: string[];
}

function summarizeStatus(out: string): DirtySummary {
  const lines = out.split("\n").filter((l) => l.length > 0);
  return { changed: lines.length, preview: lines.slice(0, 20) };
}

/**
 * Validator-only coordinator for the local dev-repo at `$PARADIUS_DEV_REPO`.
 *
 * Contract (intentionally narrow):
 *   1. Resolve the dev-repo path from env.
 *   2. (Optional) run a `work` callback that mutates files in the worktree.
 *   3. Run `pnpm test && pnpm build && pnpm paradius-doctor` against the
 *      worktree exactly as it stands — no stash, no rewind, no auto-commit,
 *      no push to remote.
 *   4. Return a summary including pending file changes for the human to act on.
 *
 * Why no stash/commit/push: this role exists so the agent can iterate on the
 * plugin from inside chat without surprising the operator. Publishing changes
 * is a separate, deliberate step (`pnpm paradius-install`, `git commit`,
 * `git push`) that the human owns.
 */
export async function runPluginUpdaterLifecycle(
  input: PluginUpdaterLifecycleInput,
): Promise<{ ok: boolean; message: string }> {
  const cfg = resolveDevRepo(input.env);
  const readStatus = input.readStatus ?? ((args: string[]) => readGitOutput(args));
  const pnpm = input.pnpm ?? ((s: PnpmScript) => runPnpmScript(cfg.path, s));

  if (input.work) {
    const w = await input.work();
    if (!w.ok) {
      return {
        ok: false,
        message: `Failed at step work. ${w.error ?? w.output}\nRecovery: inspect ${cfg.path} and re-run.`,
      };
    }
  }

  const val = await stepValidate(cfg.path, pnpm);
  if (!val.ok) {
    return {
      ok: false,
      message: `Failed at step validate. ${val.error ?? val.output}\nRecovery: fix the failing script in ${cfg.path}; uncommitted work was left in place.`,
    };
  }

  let summary: DirtySummary = { changed: 0, preview: [] };
  try {
    const statusOut = await readStatus(["-C", cfg.path, "status", "--porcelain"]);
    summary = summarizeStatus(statusOut);
  } catch {
    // Best effort — if git status fails we still report validation success.
  }

  const dirtyLine =
    summary.changed === 0
      ? "Worktree clean."
      : `Worktree has ${summary.changed} pending change${summary.changed === 1 ? "" : "s"}:\n${summary.preview.map((l) => `  ${l}`).join("\n")}`;

  return {
    ok: true,
    message: [
      `Validation passed at ${cfg.path}.`,
      "Ran: pnpm test, pnpm build, pnpm paradius-doctor.",
      dirtyLine,
      summary.changed > 0
        ? "Next: commit/push manually when ready, then run `pnpm paradius-install` from a real terminal to promote."
        : "Next: nothing to promote; run again after editing files in the dev repo.",
    ].join("\n"),
  };
}
