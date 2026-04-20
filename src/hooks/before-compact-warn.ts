import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { logParadius } from "../lib/logger.js";

const HOOK = "before-compact-warn";

async function main(): Promise<void> {
  try {
    await readStdinJson();
    const cwd = process.env.PARADIUS_CWD ?? process.cwd();
    await logParadius(cwd, { event: "hook.beforeCompactWarn", decision: "warn" });
    emit({
      user_message:
        "About to compact context. Session state lives in `.cursor-session/<sessionId>/budget/` and " +
        "`.cursor-session/<sessionId>/breadcrumbs/`. Recovery after compaction is via " +
        "`paradius_recover_session({ session_id })`. Do not lose the session id.",
    });
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
