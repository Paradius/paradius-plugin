export type CmdClass =
  | "safe"
  | "mutator-local"
  | "mutator-remote"
  | "catastrophic"
  | "install-forbidden"
  | "unknown";

export function classify(cmd: string): CmdClass {
  const norm = cmd.trim();

  if (/\b(pnpm|npm|yarn|bun)\s+(run\s+)?paradius-install\b/.test(norm)) return "install-forbidden";
  if (/\bnode\s+.*paradius-install\.mjs\b/.test(norm)) return "install-forbidden";

  if (!/^git\b/.test(norm)) return "unknown";

  if (/\bpush\s+(--force|-f)\b/.test(norm)) return "catastrophic";
  if (/\breset\s+--hard\b/.test(norm)) return "catastrophic";
  if (/\bclean\s+.*-f.*d\b/.test(norm)) return "catastrophic";
  if (/\bbranch\s+-D\s+(main|master)\b/.test(norm)) return "catastrophic";

  if (/\b(push|pull|fetch\s+--prune)\b/.test(norm)) return "mutator-remote";

  if (
    /\b(commit|add|stash|restore|checkout|switch|merge|rebase|cherry-pick|reset|tag|branch)\b/.test(
      norm,
    )
  ) {
    return "mutator-local";
  }

  return "safe";
}
