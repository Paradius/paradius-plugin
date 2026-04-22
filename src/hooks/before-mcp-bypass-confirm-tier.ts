import { resolveHookCwd } from "../lib/hook-cwd.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog } from "../lib/logger.js";

const HOOK = "before-mcp-bypass-confirm-tier";

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const { cwd } = await resolveHookCwd(raw);

    if (process.env.PARADIUS_SUBAGENT_SESSION === "1") {
      await appendLog(HOOK, cwd, { decision: "deny-subagent-bypass-confirm" });
      emit({
        permission: "deny",
        user_message:
          "Paradius: bypass confirmation is only allowed from the main chat. Subagent sessions cannot call paradius_bypass_confirm.",
        agent_message:
          "Tier gate: PARADIUS_SUBAGENT_SESSION=1 — nested/subagent runs must not confirm bypass; only the main session may grant consent.",
      });
      return;
    }

    await appendLog(HOOK, cwd, { decision: "allow-bypass-confirm" });
    emit({ permission: "allow" });
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
