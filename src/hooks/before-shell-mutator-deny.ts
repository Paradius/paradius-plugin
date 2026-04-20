import { classify } from "../lib/command-classifier.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { logParadius } from "../lib/logger.js";
import { decideShellMutatorPolicy } from "../lib/shell-mutator-policy.js";

const HOOK = "before-shell-mutator-deny";

interface StdinShape {
  command?: string;
  cwd?: string;
}

async function main(): Promise<void> {
  try {
    const input = await readStdinJson<StdinShape>();
    const command = (input.command ?? "").trim();
    const cwd = input.cwd ?? process.cwd();
    const decision = decideShellMutatorPolicy({ command, cwd }, process.env);
    const cmdClass = classify(command);
    const perm = "permission" in decision && decision.permission ? decision.permission : "allow";
    logParadius(cwd, {
      event: "hook.beforeShellMutatorDeny",
      cmd: command.slice(0, 500),
      cmdClass,
      decision: perm,
    });
    emit(decision);
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
