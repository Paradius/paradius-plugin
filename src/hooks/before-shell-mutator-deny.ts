import { ROLES_TABLE } from "../config/roles/data.js";
import { canonicalDispatchRole } from "../config/roles/resolver.js";
import { isBypassed } from "../lib/bypass-state.js";
import { classify } from "../lib/command-classifier.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog, logParadius } from "../lib/logger.js";
import { resolveSessionId } from "../lib/session-state.js";
import { decideShellMutatorPolicy } from "../lib/shell-mutator-policy.js";
import { ShellStdinSchema } from "./hook-schemas.js";

const HOOK = "before-shell-mutator-deny";

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const input = ShellStdinSchema.parse(raw);
    const command = (input.command ?? "").trim();
    const cwd = input.cwd ?? process.cwd();
    const bypassCwd = process.env.PARADIUS_CWD ?? process.cwd();
    const sessionId = resolveSessionId(process.env);
    if (await isBypassed(bypassCwd, sessionId)) {
      await appendLog(HOOK, bypassCwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }
    const decision = decideShellMutatorPolicy({ command, cwd }, process.env);
    const cmdClass = classify(command);
    const perm = "permission" in decision && decision.permission ? decision.permission : "allow";
    await logParadius(cwd, {
      event: "hook.beforeShellMutatorDeny",
      cmd: command.slice(0, 500),
      cmdClass,
      decision: perm,
    });
    const roleName = process.env.PARADIUS_SUBAGENT_ROLE ?? "";
    const roleCfg = ROLES_TABLE[canonicalDispatchRole(roleName)];
    if (
      perm === "allow" &&
      roleCfg?.release_scope === "customer" &&
      (cmdClass === "mutator-local" || cmdClass === "mutator-remote")
    ) {
      await appendLog("shell-policy-customer-release", cwd, {
        role: roleName,
        cmdClass,
        command: command.slice(0, 500),
      });
    }
    emit(decision);
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
