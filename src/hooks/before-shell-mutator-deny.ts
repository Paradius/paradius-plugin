import { ROLES_TABLE } from "../config/roles/data.js";
import { canonicalDispatchRole } from "../config/roles/resolver.js";
import { isBypassed } from "../lib/bypass-state.js";
import { classify } from "../lib/command-classifier.js";
import { resolveHookCwd } from "../lib/hook-cwd.js";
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
    // Prefer the stdin-provided cwd (it's the shell call site); fall back to
    // the workspace resolver so log writes land in the workspace regardless.
    const { cwd: workspaceCwd } = await resolveHookCwd(raw);
    const cwd = input.cwd ?? workspaceCwd;
    const sessionId = resolveSessionId(process.env);
    if (await isBypassed(workspaceCwd, sessionId)) {
      await appendLog(HOOK, workspaceCwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }
    const decision = decideShellMutatorPolicy({ command, cwd }, process.env);
    const cmdClass = classify(command);
    const perm = "permission" in decision && decision.permission ? decision.permission : "allow";
    // Log to the workspace log so it co-locates with other Paradius events.
    // `shellCwd` preserves the shell-call-site cwd as observability metadata.
    await logParadius(workspaceCwd, {
      event: "hook.beforeShellMutatorDeny",
      cmd: command.slice(0, 500),
      cmdClass,
      decision: perm,
      shellCwd: cwd,
    });
    const roleName = process.env.PARADIUS_SUBAGENT_ROLE ?? "";
    const roleCfg = ROLES_TABLE[canonicalDispatchRole(roleName)];
    if (
      perm === "allow" &&
      roleCfg?.release_scope === "customer" &&
      (cmdClass === "mutator-local" || cmdClass === "mutator-remote")
    ) {
      await appendLog("shell-policy-customer-release", workspaceCwd, {
        role: roleName,
        cmdClass,
        command: command.slice(0, 500),
        shellCwd: cwd,
      });
    }
    emit(decision);
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
