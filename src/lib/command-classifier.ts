import { isCatastrophicNonGit } from "./catastrophic-non-git.js";

/** Strips `FOO=bar` / `GIT_DIR=...` prefixes so `GIT_DIR=x git push` classifies as git. */
export function stripLeadingEnvAssignments(cmd: string): string {
  let s = cmd.trim();
  for (;;) {
    const m = /^(?:[A-Za-z_][A-Za-z0-9_]*=\S+\s+)/.exec(s);
    if (!m) break;
    s = s.slice(m[0].length).trimStart();
  }
  return s;
}

export type CmdClass =
  | "safe"
  | "mutator-local"
  | "mutator-remote"
  | "catastrophic"
  | "install-forbidden"
  | "unknown";

export function classify(cmd: string): CmdClass {
  const norm = cmd.trim();

  if (isCatastrophicNonGit(norm)) return "catastrophic";

  if (/\b(pnpm|npm|yarn|bun)\s+(run\s+)?paradius-install\b/.test(norm)) return "install-forbidden";
  if (/\bnode\s+.*paradius-install\.mjs\b/.test(norm)) return "install-forbidden";

  const forGit = stripLeadingEnvAssignments(norm);
  if (!/^git\b/.test(forGit)) return "unknown";

  if (/\bpush\s+(--force|-f)\b/.test(forGit)) return "catastrophic";
  if (/\breset\s+--hard\b/.test(forGit)) return "catastrophic";
  if (/\bclean\s+.*-f.*d\b/.test(forGit)) return "catastrophic";
  if (/\bbranch\s+-D\s+(main|master)\b/.test(forGit)) return "catastrophic";

  if (/\b(push|pull|fetch\s+--prune)\b/.test(forGit)) return "mutator-remote";

  if (
    /\b(commit|add|stash|restore|checkout|switch|merge|rebase|cherry-pick|reset|tag|branch)\b/.test(
      forGit,
    )
  ) {
    return "mutator-local";
  }

  return "safe";
}
