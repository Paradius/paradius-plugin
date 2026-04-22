import { classify } from "./command-classifier.js";

export type ShellHookDecision =
  | { permission: "allow" }
  | { permission: "deny"; user_message: string; agent_message?: string }
  | { permission: "ask"; user_message: string };

export function decideShellMutatorPolicy(
  input: { command: string; cwd?: string },
  env: NodeJS.ProcessEnv = process.env,
): ShellHookDecision {
  const cls = classify(input.command);
  const isSubagent = env.PARADIUS_SUBAGENT_SESSION === "1";
  const role = env.PARADIUS_SUBAGENT_ROLE ?? "";

  if (cls === "install-forbidden") {
    return {
      permission: "deny",
      user_message:
        "paradius-install promotes dev→installed. Never run it from chat. Open a real terminal and run " +
        "'cd $PARADIUS_DEV_REPO && pnpm paradius-install' yourself.",
      agent_message:
        "paradius-install must be run manually from a real terminal in the dev repo, not from chat or subagents.",
    };
  }

  if (cls === "safe" || cls === "unknown") {
    return { permission: "allow" };
  }

  if (!isSubagent) {
    return {
      permission: "ask",
      user_message: `You are about to run: ${input.command}. Confirm?`,
    };
  }

  return {
    permission: "deny",
    user_message: `Subagent '${role}' cannot execute git mutators. Only Main commits, with confirmation.`,
  };
}
