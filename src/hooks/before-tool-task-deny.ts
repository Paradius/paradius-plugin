import { ROLE_NAMES } from "../config/roles/index.js";
import { isBypassed } from "../lib/bypass-state.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog, logParadius } from "../lib/logger.js";
import { resolveSessionId } from "../lib/session-state.js";
import { PreToolTaskStdinSchema } from "./hook-schemas.js";

const HOOK = "before-tool-task-deny";

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    PreToolTaskStdinSchema.parse(raw);
    const cwd = process.env.PARADIUS_CWD ?? process.cwd();
    const sessionId = resolveSessionId(process.env);
    if (await isBypassed(cwd, sessionId)) {
      await appendLog(HOOK, cwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }
    const roles = ROLE_NAMES.join(", ");
    await logParadius(cwd, { event: "hook.beforeToolTaskDeny", decision: "deny" });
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
