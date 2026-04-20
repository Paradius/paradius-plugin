import { ROLES_TABLE } from "../config/roles/data.js";
import { canonicalDispatchRole } from "../config/roles/resolver.js";
import { classify } from "./command-classifier.js";
import { extractGitTargetPath } from "./git-path-extract.js";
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
  const stdCwd = input.cwd ?? process.cwd();
  const gitTarget = extractGitTargetPath(input.command);
  const cwd = gitTarget ?? stdCwd;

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
    if (cls === "mutator-remote" || cls === "catastrophic") {
      return {
        permission: "ask",
        user_message: `You are about to run: ${input.command}. Confirm?`,
      };
    }
    return { permission: "allow" };
  }

  const roleCfg = ROLES_TABLE[canonicalDispatchRole(role)];
  const scope = roleCfg?.release_scope;

  if (role === "plugin-updater" || scope === "dev") {
    const devRepo = resolveDevRepo(env).path;
    if (cwd.startsWith(devRepo)) {
      if (cls === "catastrophic") {
        return {
          permission: "deny",
          user_message: "plugin-updater cannot run catastrophic commands (force push, hard reset).",
        };
      }
      return { permission: "allow" };
    }
    return {
      permission: "deny",
      user_message: `plugin-updater only operates inside $PARADIUS_DEV_REPO (${devRepo}).`,
    };
  }

  if (scope === "customer") {
    const devRepo = resolveDevRepo(env).path;
    if (cwd.startsWith(devRepo)) {
      return {
        permission: "deny",
        user_message: `${role} has release_scope='customer' and cannot operate inside $PARADIUS_DEV_REPO (${devRepo}). Dispatch 'plugin-updater' for dev-repo work.`,
      };
    }
    if (cls === "catastrophic") {
      return {
        permission: "deny",
        user_message: `${role} cannot execute catastrophic commands (force push, hard reset, clean -fd, branch -D main/master) even in customer repo.`,
      };
    }
    return { permission: "allow" };
  }

  return {
    permission: "deny",
    user_message: `Subagent '${role}' cannot execute mutators. Only Main (with confirmation), plugin-updater in $PARADIUS_DEV_REPO, or a role with release_scope='customer' in a customer repo.`,
  };
}
