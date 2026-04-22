import { join, parse, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pathExists } from "./fs-utils.js";

export type WorkspaceCwdSource =
  | "PARADIUS_CWD"
  | "stdin_workspace_roots"
  | "stdin_cwd"
  | "CURSOR_PROJECT_DIR"
  | "WORKSPACE_FOLDER_PATHS"
  | "CURSOR_WORKSPACE"
  | "walk_up"
  | "process_cwd";

export interface ResolveWorkspaceCwdInput {
  stdinCwd?: string;
  /**
   * `workspace_roots` as delivered in Cursor's session-start stdin. Shape varies
   * across Cursor/VS Code versions: can be `string[]`, `Array<{ path: string }>`,
   * or `Array<{ uri: string }>` with `file://` URIs. `extractFirstRoot` handles
   * all three and returns `undefined` on unexpected shapes so the resolver moves
   * on to the next source instead of throwing.
   */
  stdinWorkspaceRoots?: unknown;
  env?: NodeJS.ProcessEnv;
  processCwd?: string;
}

export interface ResolvedWorkspaceCwd {
  cwd: string;
  source: WorkspaceCwdSource;
  tried: Array<{ source: WorkspaceCwdSource; value?: string; skipped?: string }>;
}

const MAX_WALK_DEPTH = 8;

/**
 * Cursor runs `session-start` with `process.cwd()` pointing to the installed plugin
 * directory and with `cwd` absent from stdin. The real workspace is reachable via:
 *   - `stdin.workspace_roots[0]` — authoritative, populated by Cursor runtime
 *   - `CURSOR_PROJECT_DIR` env — Cursor-specific, present in session-start env
 *   - `WORKSPACE_FOLDER_PATHS` env — VS Code compat (semicolon/colon separated)
 *   - `CURSOR_WORKSPACE` env — speculative; kept for future Cursor versions
 *
 * Sources we intentionally DO NOT trust:
 *   - `VSCODE_CWD` — in Cursor this is `$HOME`, which poisons every downstream
 *     check (`.paradius-profile`, Gradle detectors, scaffolding). Removed after
 *     the first real-world log confirmed the false positive.
 *
 * Priority:
 *   1. `PARADIUS_CWD` env (explicit override for tests and power users)
 *   2. `stdin.workspace_roots[0]` (Cursor runtime)
 *   3. `stdin.cwd` (rare; Cursor does not send this at session-start but other
 *      hooks like `before-mcp-dispatch` might)
 *   4. `CURSOR_PROJECT_DIR` env (Cursor runtime)
 *   5. `WORKSPACE_FOLDER_PATHS` env (VS Code compat)
 *   6. `CURSOR_WORKSPACE` env (speculative)
 *   7. Walk up from `process.cwd()` looking for `.cursor/` marker
 *      (skipped if `process.cwd()` is `$HOME`)
 *   8. `process.cwd()` as last-resort fallback
 */
export async function resolveWorkspaceCwd(
  input: ResolveWorkspaceCwdInput = {},
): Promise<ResolvedWorkspaceCwd> {
  const env = input.env ?? process.env;
  const procCwd = input.processCwd ?? process.cwd();
  const tried: ResolvedWorkspaceCwd["tried"] = [];

  const paradiusCwd = env.PARADIUS_CWD?.trim();
  tried.push({ source: "PARADIUS_CWD", value: paradiusCwd });
  if (paradiusCwd) return { cwd: paradiusCwd, source: "PARADIUS_CWD", tried };

  const firstRoot = extractFirstRoot(input.stdinWorkspaceRoots);
  tried.push({ source: "stdin_workspace_roots", value: firstRoot });
  if (firstRoot) return { cwd: firstRoot, source: "stdin_workspace_roots", tried };

  const stdinCwd = input.stdinCwd?.trim();
  tried.push({ source: "stdin_cwd", value: stdinCwd });
  if (stdinCwd) return { cwd: stdinCwd, source: "stdin_cwd", tried };

  const cursorProjectDir = env.CURSOR_PROJECT_DIR?.trim();
  tried.push({ source: "CURSOR_PROJECT_DIR", value: cursorProjectDir });
  if (cursorProjectDir) return { cwd: cursorProjectDir, source: "CURSOR_PROJECT_DIR", tried };

  const folders = env.WORKSPACE_FOLDER_PATHS?.trim();
  tried.push({ source: "WORKSPACE_FOLDER_PATHS", value: folders });
  if (folders) {
    const first = folders
      .split(/[;:]/)
      .find((p) => p.trim().length > 0)
      ?.trim();
    if (first) return { cwd: first, source: "WORKSPACE_FOLDER_PATHS", tried };
  }

  const cursorWorkspace = env.CURSOR_WORKSPACE?.trim();
  tried.push({ source: "CURSOR_WORKSPACE", value: cursorWorkspace });
  if (cursorWorkspace) return { cwd: cursorWorkspace, source: "CURSOR_WORKSPACE", tried };

  const home = env.HOME?.trim();
  const walkUpDisabled = home !== undefined && resolve(procCwd) === resolve(home);
  if (walkUpDisabled) {
    tried.push({ source: "walk_up", skipped: "process.cwd() equals $HOME" });
  } else {
    const hit = await walkUpForMarker(procCwd);
    tried.push({ source: "walk_up", value: hit ?? undefined });
    if (hit && (!home || resolve(hit) !== resolve(home))) {
      return { cwd: hit, source: "walk_up", tried };
    }
  }

  tried.push({ source: "process_cwd", value: procCwd });
  return { cwd: procCwd, source: "process_cwd", tried };
}

/**
 * Normalizes Cursor's `workspace_roots` into a single absolute path or `undefined`.
 * Accepts `string[]`, `Array<{ path: string }>`, and `Array<{ uri: string }>` where
 * `uri` may be a `file://` URL. Returns `undefined` on empty arrays, non-array input,
 * or entries that don't decode to a usable path.
 */
function extractFirstRoot(raw: unknown): string | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const first = raw[0];

  if (typeof first === "string") return first.trim() || undefined;

  if (first && typeof first === "object") {
    const obj = first as Record<string, unknown>;
    const pathLike = obj.path;
    if (typeof pathLike === "string" && pathLike.trim()) return pathLike.trim();
    const uriLike = obj.uri;
    if (typeof uriLike === "string" && uriLike.trim()) {
      try {
        return fileURLToPath(uriLike.trim());
      } catch {
        return undefined;
      }
    }
  }

  return undefined;
}

/**
 * Walks up from `start` up to `MAX_WALK_DEPTH` levels looking for a directory that
 * contains a `.cursor/` folder. Returns the absolute path of the first match, or
 * `null` if nothing is found before hitting the filesystem root.
 */
async function walkUpForMarker(start: string): Promise<string | null> {
  let current = resolve(start);
  for (let depth = 0; depth < MAX_WALK_DEPTH; depth += 1) {
    if (await pathExists(join(current, ".cursor"))) return current;
    const parent = parse(current).dir;
    if (!parent || parent === current) return null;
    current = parent;
  }
  return null;
}
