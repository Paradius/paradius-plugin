import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const SCAFFOLD_DIRS = ["breadcrumbs", "attachments", "bypass", "logs"] as const;
const GITIGNORE_NEEDLE = ".cursor-session/";

export interface ScaffoldResult {
  /**
   * True only when this run appended `.cursor-session/` to `.gitignore`. Stays
   * `false` on subsequent idempotent calls.
   */
  patchedGitignore: boolean;
}

/**
 * Ensures the session workspace layout exists so skills, hooks, and tools can
 * assume the paths are live. Idempotent: safe to call every `session-start`.
 *
 * Creates (if missing):
 *   - `<cwd>/.cursor-session/{breadcrumbs,attachments,bypass,logs}/`
 *   - `.cursor-session/` entry appended to `<cwd>/.gitignore` (once)
 *
 * Intentionally does NOT create a session-level summary file. The project
 * maintains a `no-ghost-summary-md` invariant: scaffolding that is not
 * consumed by any hook/skill is forbidden.
 *
 * Gitignore patching is best-effort. A read-only workspace or missing
 * `.gitignore` parent silently skips that step; scaffold dirs still succeed.
 */
export async function ensureSessionScaffold(cwd: string): Promise<ScaffoldResult> {
  const root = join(cwd, ".cursor-session");
  for (const sub of SCAFFOLD_DIRS) {
    await mkdir(join(root, sub), { recursive: true });
  }

  let patchedGitignore = false;
  try {
    const gitignorePath = join(cwd, ".gitignore");
    const current = await readFile(gitignorePath, "utf8").catch(() => "");
    const alreadyIgnored = current.split("\n").some((line) => line.trim() === GITIGNORE_NEEDLE);
    if (!alreadyIgnored) {
      const prefix = current.length === 0 || current.endsWith("\n") ? current : `${current}\n`;
      await writeFile(gitignorePath, `${prefix}${GITIGNORE_NEEDLE}\n`, "utf8");
      patchedGitignore = true;
    }
  } catch {
    /* Non-fatal: a read-only workspace or missing .gitignore parent shouldn't
     * brick session-start. Scaffolding dirs still succeeded. */
  }

  return { patchedGitignore };
}
