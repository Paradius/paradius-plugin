import { classify } from "./command-classifier.js";
import { resolveDevRepo } from "./plugin-repo.js";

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
  const cwd = input.cwd ?? process.cwd();

  if (cls === "install-forbidden") {
    return {
      permission: "deny",
      user_message:
        "paradius-install es promoción dev→installed. Nunca desde chat. Abrí terminal y corré " +
        "'cd $PARADIUS_DEV_REPO && pnpm paradius-install' manualmente.",
      agent_message:
        "paradius-install must be run manually from a real terminal in the dev repo, not from chat or subagents.",
    };
  }

  if (cls === "safe" || cls === "unknown") {
    return { permission: "allow" };
  }

  if (!isSubagent) {
    if (cls === "mutator-remote" || cls === "catastrophic") {
      return {
        permission: "ask",
        user_message: `Vas a correr: ${input.command}. ¿Confirmás?`,
      };
    }
    return { permission: "allow" };
  }

  if (role === "plugin-updater") {
    const devRepo = resolveDevRepo(env).path;
    if (cwd.startsWith(devRepo)) {
      if (cls === "catastrophic") {
        return {
          permission: "deny",
          user_message:
            "plugin-updater no puede ejecutar comandos catastróficos (force push, hard reset).",
        };
      }
      return { permission: "allow" };
    }
    return {
      permission: "deny",
      user_message: `plugin-updater solo opera en $PARADIUS_DEV_REPO (${devRepo}).`,
    };
  }

  return {
    permission: "deny",
    user_message: `Subagent '${role}' no puede ejecutar mutators. Solo Main (con confirmación) o plugin-updater en $PARADIUS_DEV_REPO.`,
  };
}
