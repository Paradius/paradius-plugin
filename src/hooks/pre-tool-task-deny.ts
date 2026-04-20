import { ROLE_NAMES } from "../config/roles/index.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { logParadius } from "../lib/logger.js";

const HOOK = "pre-tool-task-deny";

async function main(): Promise<void> {
  try {
    await readStdinJson();
    const cwd = process.env.PARADIUS_CWD ?? process.cwd();
    const roles = ROLE_NAMES.join(", ");
    logParadius(cwd, { event: "hook.preToolTaskDeny", decision: "deny" });
    emit({
      permission: "deny",
      user_message: "Paradius blocks Task tool. Use mcp_paradius_dispatch instead.",
      agent_message: `The Task tool is blocked by the Paradius plugin. Dispatches must go through the deterministic dispatcher. Use mcp_paradius_dispatch({role: "...", task: "..."}) instead. Available roles: ${roles}. See docs/roles.md for details.`,
    });
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
