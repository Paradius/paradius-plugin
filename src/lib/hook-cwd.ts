import { type ResolvedWorkspaceCwd, resolveWorkspaceCwd } from "./workspace-resolve.js";

/**
 * Resolve the workspace cwd for a Cursor hook invocation.
 *
 * Cursor runs every hook with `process.cwd()` pointing at the installed plugin
 * directory (`~/.cursor/plugins/local/paradius-cursor-plugin`), not the user's
 * workspace. A naive `process.env.PARADIUS_CWD ?? process.cwd()` therefore
 * leaks every hook log into the plugin install tree (see Bug 17).
 *
 * This helper is the single entry point for hooks: feed it the raw parsed
 * stdin and it delegates to {@link resolveWorkspaceCwd} with the right keys.
 * Returns the full resolution with `source` + `tried` so hooks can log
 * provenance when needed (`PARADIUS_DEBUG=1`).
 *
 * Prefers (in order): `PARADIUS_CWD` env → stdin `workspace_roots` → stdin
 * `cwd` → `CURSOR_PROJECT_DIR` → `WORKSPACE_FOLDER_PATHS` → walk-up for
 * `.cursor/` marker → `process.cwd()` as last resort.
 */
export async function resolveHookCwd(
  stdin: unknown,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ResolvedWorkspaceCwd> {
  const shape =
    stdin && typeof stdin === "object" && !Array.isArray(stdin)
      ? (stdin as Record<string, unknown>)
      : {};
  return resolveWorkspaceCwd({
    stdinCwd: typeof shape.cwd === "string" ? shape.cwd : undefined,
    stdinWorkspaceRoots: shape.workspace_roots,
    env,
  });
}
