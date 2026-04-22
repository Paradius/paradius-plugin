import { assertHookBuilt, result, spawnHook } from "./lib.mjs";

/**
 * `session-start` must resolve the real workspace cwd when Cursor runs the hook with a
 * misleading `process.cwd()` (e.g. `$HOME`) and no `cwd` in stdin — via `PARADIUS_CWD`,
 * `workspace_roots`, `CURSOR_PROJECT_DIR`, `WORKSPACE_FOLDER_PATHS`, or walk-up.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "mcp-hook-cwd-resolution",
    title: "Session-start cwd resolution: workspace recovered from env/walk-up, not process.cwd()",
    severity: /** @type {const} */ ("P0"),
  };

  try {
    await assertHookBuilt("session-start", ctx.distDir);
  } catch (err) {
    return result({
      ...base,
      status: "skipped",
      summary: err instanceof Error ? err.message : String(err),
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const workspace = await ctx.sandboxChild("mcp-hook-workspace");
  const wrongCwd = await ctx.sandboxChild("mcp-hook-wrong-cwd");

  const savedEnv = {
    WORKSPACE_FOLDER_PATHS: process.env.WORKSPACE_FOLDER_PATHS,
    VSCODE_CWD: process.env.VSCODE_CWD,
    CURSOR_WORKSPACE: process.env.CURSOR_WORKSPACE,
    CURSOR_PROJECT_DIR: process.env.CURSOR_PROJECT_DIR,
    PARADIUS_CWD: process.env.PARADIUS_CWD,
  };
  for (const k of Object.keys(savedEnv)) Reflect.deleteProperty(process.env, k);

  try {
    const runs = {
      paradius: await spawnHook({
        hook: "session-start",
        stdin: { session_id: "sess-mcp-cwd-paradius" },
        cwd: wrongCwd,
        env: { PARADIUS_CWD: workspace, PARADIUS_SESSION_ID: "sess-mcp-cwd-paradius" },
      }),
      workspaceRoots: await spawnHook({
        hook: "session-start",
        stdin: { session_id: "sess-mcp-cwd-wsroots", workspace_roots: [workspace] },
        cwd: wrongCwd,
        env: { PARADIUS_SESSION_ID: "sess-mcp-cwd-wsroots" },
      }),
      cursorProjectDir: await spawnHook({
        hook: "session-start",
        stdin: { session_id: "sess-mcp-cwd-projdir" },
        cwd: wrongCwd,
        env: { CURSOR_PROJECT_DIR: workspace, PARADIUS_SESSION_ID: "sess-mcp-cwd-projdir" },
      }),
      wsPaths: await spawnHook({
        hook: "session-start",
        stdin: { session_id: "sess-mcp-cwd-wspaths" },
        cwd: wrongCwd,
        env: { WORKSPACE_FOLDER_PATHS: workspace, PARADIUS_SESSION_ID: "sess-mcp-cwd-wspaths" },
      }),
    };

    const budgets = Object.fromEntries(
      Object.entries(runs).map(([k, r]) => [k, r.json?.env?.PARADIUS_BUDGET_PATH ?? null]),
    );
    const okFlags = Object.fromEntries(
      Object.entries(budgets).map(([k, p]) => [k, Boolean(p?.startsWith(workspace))]),
    );
    const allOk = Object.values(okFlags).every(Boolean);

    return result({
      ...base,
      status: allOk ? "pass" : "fail",
      summary: allOk
        ? "session-start recovers workspace via PARADIUS_CWD, stdin.workspace_roots, CURSOR_PROJECT_DIR, and WORKSPACE_FOLDER_PATHS"
        : `cwd resolution broken: ${JSON.stringify(okFlags)}`,
      evidence: {
        workspace,
        wrongCwd,
        budgets,
        okFlags,
        stderr: Object.fromEntries(
          Object.entries(runs).map(([k, r]) => [k, r.stderr.slice(0, 300)]),
        ),
      },
      nextStep: allOk
        ? "Delivery: confirm a fresh Cursor chat reports profile=<expected> in [PARADIUS_ACTIVE]."
        : "Fix workspace resolution in `src/lib/workspace-resolve.ts` and wire it in `session-start.ts`; rebuild and reinstall.",
    });
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) Reflect.deleteProperty(process.env, k);
      else process.env[k] = v;
    }
  }
}
