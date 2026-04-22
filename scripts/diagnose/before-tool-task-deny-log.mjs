import { assertHookBuilt, lastLogEntry, readParadiusLog, result, spawnHook } from "./lib.mjs";

/**
 * `before-tool-task-deny` must log `session_id`, `cwd`, and `task_preview` on
 * each deny so denials are correlated with session and workspace.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "before-tool-task-deny-log",
    title: "before-tool-task-deny log entry includes session_id, cwd, task_preview",
    severity: /** @type {const} */ ("P2"),
  };

  try {
    await assertHookBuilt("before-tool-task-deny", ctx.distDir);
  } catch (err) {
    return result({
      ...base,
      status: "skipped",
      summary: err instanceof Error ? err.message : String(err),
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const cwd = await ctx.sandboxChild("before-tool-task-deny-log");
  const sid = "sess-before-tool-task-deny";
  const description =
    "a task description longer than 120 chars — used to verify preview truncation to 120 chars exactly for the before-tool-task-deny-log probe, ok";

  await spawnHook({
    hook: "before-tool-task-deny",
    stdin: {
      tool_name: "Task",
      tool_input: { description, prompt: "ignored-by-preview-preference" },
    },
    cwd,
    env: { PARADIUS_CWD: cwd, PARADIUS_SESSION_ID: sid },
  });

  const entries = await readParadiusLog(cwd);
  const denyEntry = lastLogEntry(entries, (e) => e.event === "hook.beforeToolTaskDeny");

  if (!denyEntry) {
    return result({
      ...base,
      status: "fail",
      summary: "no hook.beforeToolTaskDeny entry in log",
      evidence: { logEntries: entries.length },
      nextStep: "Verify before-tool-task-deny still reaches logParadius()",
    });
  }

  const hasSession = denyEntry.session_id === sid || denyEntry.sessionId === sid;
  const hasCwd = typeof denyEntry.cwd === "string" && denyEntry.cwd.length > 0;
  const preview = denyEntry.task_preview;
  const hasPreview =
    typeof preview === "string" && preview.length > 0 && description.startsWith(preview);

  const ok = hasSession && hasCwd && hasPreview;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? "deny entry carries session_id, cwd, and a non-empty task_preview"
      : `deny entry missing fields (session=${hasSession}, cwd=${hasCwd}, preview=${hasPreview})`,
    evidence: {
      entryKeys: Object.keys(denyEntry),
      denyEntry,
    },
    nextStep: ok
      ? "None."
      : "Enrich `logParadius` in `before-tool-task-deny` with `session_id`, `cwd`, and `task_preview`.",
  });
}
