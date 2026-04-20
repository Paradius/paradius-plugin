/**
 * Catastrophic non-git commands. Each regex tests the raw command text
 * (after trim). Patterns avoid matching normal dev workflows like
 * `rm -rf node_modules`.
 *
 * Detection combines three layers:
 *   1. Canonical regex patterns (CATASTROPHIC_NON_GIT_PATTERNS) for
 *      well-known forms (`rm -rf /`, `mkfs`, fork bomb, …).
 *   2. Shell-wrapper unwrapping (`bash -c 'rm -rf /'`, `sh -c "…"`)
 *      which recursively re-runs detection on the quoted payload.
 *   3. Sub-command decomposition: split on `;`, `|`, `&&`, `||`, `$()`,
 *      and backtick subshells, then re-run detection on each piece.
 *   4. Token-level `rm` inspection that handles path-prefixed binaries
 *      (`/bin/rm`), split flags (`rm -r -f /`), and root-equivalent
 *      targets (`/`, `/*`, `$HOME`, `~`, `/bin`, `/etc`, …).
 */
export const CATASTROPHIC_NON_GIT_PATTERNS: RegExp[] = [
  // Flags after "-" are matched case-sensitively in a class: [Rf] would miss lowercase "r".
  /^rm\s+-[RrFf]+\s+\/(?:\s|$)/,
  /(?:\||;|&&)\s*(?:sudo\s+)?(?:bash|sh|zsh|ksh|fish)\b/,
  /^chmod\s+(?:-R\s+)?0+\s+\//,
  /^dd\b.*\bof\s*=\s*\/dev\/(?:sd[a-z0-9]*|nvme\d+n\d+|disk\d|hd[a-z0-9]*|mmcblk\w*)\b/,
  /^mkfs(?:\.\w+)?\b/,
  /^shred\b/,
  /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/,
  /\|\s*dd\b/,
  /^sudo\b.*\b--remove-home\b/,
  /^ssh-keygen\b.*\b-f\s+\/(?!tmp\/)/,
  // find-based recursive deletion rooted at `/`, `$HOME`, or `~`.
  /\bfind\s+(?:\/|\$HOME|~)\S*\s+[^|;&]*-delete\b/,
  /\bfind\s+(?:\/|\$HOME|~)\S*\s+[^|;&]*-exec\s+(?:\S*\/)?rm\b/,
];

const MAX_UNWRAP_DEPTH = 4;

export function isCatastrophicNonGit(cmd: string): boolean {
  return isCatastrophicInternal(cmd.trim(), 0);
}

function isCatastrophicInternal(cmd: string, depth: number): boolean {
  if (depth > MAX_UNWRAP_DEPTH) return false;
  const norm = cmd.trim();
  if (!norm) return false;

  for (const re of CATASTROPHIC_NON_GIT_PATTERNS) {
    if (re.test(norm)) return true;
  }

  for (const inner of unwrapShellC(norm)) {
    if (isCatastrophicInternal(inner, depth + 1)) return true;
  }

  const subs = extractSubCommands(norm);
  for (const s of subs) {
    if (isCatastrophicInternal(s, depth + 1)) return true;
  }

  if (isCatastrophicRmInvocation(norm)) return true;

  return false;
}

/**
 * Extract the quoted payload of any `bash -c '…'` / `sh -c "…"` style wrapper.
 * Returns the inner command strings so callers can re-classify them.
 */
function unwrapShellC(cmd: string): string[] {
  const out: string[] = [];
  const re = /\b(?:bash|sh|zsh|dash|ksh)\s+-c\s+(['"])((?:\\.|(?!\1).)*)\1/g;
  let m = re.exec(cmd);
  while (m !== null) {
    out.push(m[2]);
    m = re.exec(cmd);
  }
  return out;
}

/**
 * Split a command line into the sub-pieces that should be classified
 * independently. Handles shell separators (`;`, `|`, `&&`, `||`), `$()`
 * subshells, and backtick subshells. Quoted regions are preserved.
 *
 * Returns only the decomposed pieces; callers still classify the
 * original string themselves, so we never include a copy of the full
 * input here (that would cause infinite recursion).
 */
function extractSubCommands(cmd: string): string[] {
  const out: string[] = [];
  let buf = "";
  let i = 0;
  let quote: string | null = null;
  let hasSeparator = false;

  while (i < cmd.length) {
    const c = cmd[i];
    const next = cmd[i + 1];

    if (quote) {
      buf += c;
      if (c === "\\" && next !== undefined) {
        buf += next;
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i++;
      continue;
    }

    if (c === '"' || c === "'") {
      quote = c;
      buf += c;
      i++;
      continue;
    }

    if (c === "`") {
      let j = i + 1;
      while (j < cmd.length && cmd[j] !== "`") {
        if (cmd[j] === "\\" && j + 1 < cmd.length) {
          j += 2;
          continue;
        }
        j++;
      }
      out.push(cmd.slice(i + 1, j));
      i = j + 1;
      continue;
    }

    if (c === "$" && next === "(") {
      let depth = 1;
      let j = i + 2;
      while (j < cmd.length && depth > 0) {
        if (cmd[j] === "(") depth++;
        else if (cmd[j] === ")") {
          depth--;
          if (depth === 0) break;
        }
        j++;
      }
      out.push(cmd.slice(i + 2, j));
      i = j + 1;
      continue;
    }

    if (c === ";" || c === "|" || c === "&") {
      hasSeparator = true;
      if (buf.trim()) out.push(buf.trim());
      buf = "";
      while (i < cmd.length && (cmd[i] === ";" || cmd[i] === "|" || cmd[i] === "&")) {
        i++;
      }
      continue;
    }

    buf += c;
    i++;
  }

  if (hasSeparator && buf.trim()) out.push(buf.trim());
  return out;
}

/**
 * Inspect a single sub-command and report whether it is an `rm` call
 * (or path-prefixed `rm` like `/bin/rm`) that combines recursive +
 * force flags with a root-equivalent target. Handles split flag forms
 * such as `rm -r -f /`, which the canonical regex misses.
 */
function isCatastrophicRmInvocation(sub: string): boolean {
  const toks = tokenize(sub);
  if (toks.length === 0) return false;

  let i = 0;
  while (i < toks.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(toks[i])) i++;
  if (i < toks.length && toks[i] === "sudo") {
    i++;
    while (i < toks.length && toks[i].startsWith("-")) i++;
  }
  if (i >= toks.length) return false;

  const head = toks[i];
  if (head !== "rm" && !/(?:^|\/)rm$/.test(head)) return false;

  const rest = toks.slice(i + 1);
  const flagTokens: string[] = [];
  const positional: string[] = [];
  for (const t of rest) {
    if (t === "--") continue;
    if (t.startsWith("-")) flagTokens.push(t);
    else positional.push(t);
  }

  if (!rmFlagsHaveRecursiveAndForce(flagTokens)) return false;

  return positional.some(isRootEquivalentTarget);
}

function tokenize(s: string): string[] {
  const out: string[] = [];
  const re = /\S+/g;
  let m = re.exec(s);
  while (m !== null) {
    out.push(m[0]);
    m = re.exec(s);
  }
  return out;
}

function rmFlagsHaveRecursiveAndForce(flags: string[]): boolean {
  let hasR = false;
  let hasF = false;
  for (const t of flags) {
    if (t === "--recursive") {
      hasR = true;
      continue;
    }
    if (t === "--force") {
      hasF = true;
      continue;
    }
    if (t.startsWith("--")) continue;
    for (const c of t.slice(1)) {
      if (c === "r" || c === "R") hasR = true;
      else if (c === "f" || c === "F") hasF = true;
    }
  }
  return hasR && hasF;
}

/**
 * Root-equivalent targets that, when combined with `rm -rf`, destroy
 * the user's system (or effectively so). Matches exact tokens plus
 * trailing-slash / glob variants (`/bin/`, `/bin/*`); does NOT match
 * deeper sub-paths like `/home/user/project` to keep false positives
 * manageable.
 */
function isRootEquivalentTarget(tok: string): boolean {
  if (tok === "/" || tok === "/*") return true;
  if (/^\$HOME(?:\/\*?)?$/.test(tok)) return true;
  if (/^~(?:\/\*?)?$/.test(tok)) return true;
  if (/^\/(?:bin|etc|usr|var|home|root|boot|lib|lib64|sbin|sys|proc|dev)(?:\/\*?)?$/.test(tok)) {
    return true;
  }
  return false;
}
