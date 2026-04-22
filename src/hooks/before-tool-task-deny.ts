import { ROLE_NAMES } from "../config/roles/index.js";
import { isBypassed } from "../lib/bypass-state.js";
import { resolveHookCwd } from "../lib/hook-cwd.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog, logParadius } from "../lib/logger.js";
import { resolveToolSessionId } from "../lib/session-state.js";
import { PreToolTaskStdinSchema } from "./hook-schemas.js";

const HOOK = "before-tool-task-deny";

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    PreToolTaskStdinSchema.parse(raw);
    const { cwd } = await resolveHookCwd(raw);
    const sessionId = await resolveToolSessionId(process.env, {}, cwd);
    if (await isBypassed(cwd, sessionId)) {
      await appendLog(HOOK, cwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }

    const toolInput =
      raw && typeof raw === "object"
        ? ((raw as Record<string, unknown>).tool_input as Record<string, unknown> | undefined)
        : undefined;
    const taskPreview =
      typeof toolInput?.description === "string"
        ? toolInput.description.slice(0, 120)
        : typeof toolInput?.prompt === "string"
          ? toolInput.prompt.slice(0, 120)
          : null;

    const roles = ROLE_NAMES.join(", ");
    await logParadius(cwd, {
      event: "hook.beforeToolTaskDeny",
      decision: "deny",
      session_id: sessionId,
      cwd,
      task_preview: taskPreview,
    });
    emit({
      permission: "deny",
      user_message: "Paradius blocks Task tool. Use mcp_paradius_dispatch instead.",
      agent_message: `The Task tool is blocked by the Paradius plugin. Dispatches must go through the deterministic dispatcher. Use mcp_paradius_dispatch({role: "...", task: "..."}) instead. Available roles: ${roles}. See docs/roles.md for details.`,
    });
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
