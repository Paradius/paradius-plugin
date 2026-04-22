import { isBypassed } from "../lib/bypass-state.js";
import { resolveHookCwd } from "../lib/hook-cwd.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog, logParadius } from "../lib/logger.js";
import { resolveToolSessionId } from "../lib/session-state.js";
import { ShellStdinSchema } from "./hook-schemas.js";

const HOOK = "before-shell-agent-deny";

// Match `agent`/`cursor-agent` only when it is an actual command token:
// 1. At command start or after a shell separator (`;`, `&&`, `||`, `|`, backtick, `$(`).
// 2. Or preceded by a path (`/foo/agent`, `~/bin/agent`).
// 3. Or env-prefixed / exec forms (`env FOO=1 cursor-agent`, `FOO=1 cursor-agent`, `exec cursor-agent`).
// Avoids false positives on prose like `echo "ask the agent"`.
const AGENT_INVOCATION =
  /(?:^|[;&|`]|\$\()\s*(?:cursor-agent|agent)\b|(?:^|\s)\S*\/(?:cursor-)?agent\b|(?:^|\s)(?:env\s+)?[A-Z_][A-Z0-9_]*=\S*\s+(?:cursor-agent|agent)\b|(?:^|\s)exec\s+(?:cursor-agent|agent)\b/;

const ALLOWED_SUBCOMMANDS = [
  /\b(?:cursor-agent|agent)\s+status\b/,
  /\b(?:cursor-agent|agent)\s+--version\b/,
  /\b(?:cursor-agent|agent)\s+--help\b/,
  /\b(?:cursor-agent|agent)\s+login\b/,
  /\b(?:cursor-agent|agent)\s+logout\b/,
  /\b(?:cursor-agent|agent)\s+--list-models\b/,
];

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const input = ShellStdinSchema.parse(raw);
    const { cwd } = await resolveHookCwd(raw);
    const cmd = (input.command ?? "").trim();
    if (!AGENT_INVOCATION.test(cmd)) {
      emit({});
      return;
    }
    if (ALLOWED_SUBCOMMANDS.some((re) => re.test(cmd))) {
      emit({});
      return;
    }
    const sessionId = await resolveToolSessionId(process.env, {}, cwd);
    if (await isBypassed(cwd, sessionId)) {
      await appendLog(HOOK, cwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }
    await logParadius(cwd, {
      event: "hook.beforeShellAgentDeny",
      session_id: sessionId,
      cmd: cmd.slice(0, 500),
      decision: "deny",
    });
    emit({
      permission: "deny",
      user_message: "Direct `agent` CLI calls are blocked by Paradius. Use mcp_paradius_dispatch.",
      agent_message:
        "Direct invocation of cursor-agent CLI is forbidden. All subagent dispatches must go through " +
        "the Paradius dispatcher via the mcp_paradius_dispatch MCP tool. Diagnostic-only subcommands " +
        "(status, --version, --help, login, logout, --list-models) are allowed.",
    });
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
