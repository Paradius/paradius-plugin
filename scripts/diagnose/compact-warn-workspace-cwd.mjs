import { access } from "node:fs/promises";
import { join } from "node:path";
import { lastLogEntry, readParadiusLog, result, spawnHook } from "./lib.mjs";

/**
 * Secondary hooks (`before-tool-task-deny`, `before-shell-agent-deny`,
 * `before-compact-warn`, …) must write log lines to the resolved workspace cwd
 * (via `resolveHookCwd(stdin)`), not to whatever `process.cwd()` happens to be
 * (often the installed plugin directory).
 *
 * The fix routes every hook through `resolveHookCwd(stdin)`, which prefers
 * `stdin.workspace_roots[0]` so Cursor-style envelopes land logs in the
 * workspace.
 *
 * Probe: spawn `before-compact-warn` (the smallest non-destructive hook) with
 * a synthetic workspace root and assert its log line is written to the
 * workspace's `.cursor-session/logs/paradius.ndjson` — not to the plugin
 * install dir.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "compact-warn-workspace-cwd",
    title: "Hooks write log lines to the resolved workspace cwd (not plugin install)",
    severity: /** @type {const} */ ("P1"),
  };

  const fakeWorkspace = await ctx.sandboxChild("fake-workspace");
  const pluginInstallShadow = await ctx.sandboxChild("fake-plugin-install");

  const stdin = {
    hook_event_name: "PreCompact",
    workspace_roots: [fakeWorkspace],
  };

  let hookOk = false;
  let hookStderr = "";
  try {
    const run = await spawnHook({
      hook: "before-compact-warn",
      stdin,
      // Mimic Cursor: cwd is the plugin install dir, PARADIUS_CWD is absent.
      cwd: pluginInstallShadow,
      env: {
        PARADIUS_CWD: "",
        HOME: ctx.sandboxRoot,
      },
    });
    hookOk = run.code === 0;
    hookStderr = run.stderr;
  } catch (err) {
    hookStderr = err instanceof Error ? err.message : String(err);
  }

  const workspaceLog = await readParadiusLog(fakeWorkspace);
  const installLog = await readParadiusLog(pluginInstallShadow);
  const warnEntry = lastLogEntry(workspaceLog, (e) => e?.event === "hook.beforeCompactWarn");
  const leakedInstallEntry = lastLogEntry(installLog, (e) => e?.event === "hook.beforeCompactWarn");

  let workspaceLogFileExists = false;
  try {
    await access(join(fakeWorkspace, ".cursor-session", "logs", "paradius.ndjson"));
    workspaceLogFileExists = true;
  } catch {
    workspaceLogFileExists = false;
  }

  const ok = hookOk && workspaceLogFileExists && warnEntry !== null && leakedInstallEntry === null;
  const summary = ok
    ? "before-compact-warn logged to the workspace cwd via resolveHookCwd"
    : !hookOk
      ? `before-compact-warn exited non-zero; stderr=${hookStderr.slice(0, 200)}`
      : !workspaceLogFileExists
        ? "workspace log file was not created — resolveHookCwd resolved the wrong path"
        : warnEntry === null
          ? "workspace log is missing the beforeCompactWarn entry"
          : "log leaked into the plugin install directory (resolveHookCwd not applied)";

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary,
    evidence: {
      fakeWorkspace,
      pluginInstallShadow,
      hookOk,
      workspaceLogFileExists,
      warnEntryFound: warnEntry !== null,
      leakedIntoInstall: leakedInstallEntry !== null,
      hookStderrPreview: hookStderr.slice(0, 200),
    },
    nextStep: ok
      ? "None."
      : "Audit every hook in `src/hooks/` and route the cwd through `resolveHookCwd(raw)` (see `src/lib/hook-cwd.ts`).",
  });
}
