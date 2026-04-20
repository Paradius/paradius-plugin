import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

const SCRIPT_EXTENSIONS = [".mjs", ".cjs", ".js"];

function hasScriptExtension(value) {
  for (const ext of SCRIPT_EXTENSIONS) {
    if (value.endsWith(ext)) return true;
  }
  return false;
}

/**
 * Resolve relative script paths in a single server's `args` array against `destDir`.
 * Mutates `server.args` in place and returns the count of entries rewritten.
 *
 * Only values that (a) are strings, (b) do not start with `-` (flag guard), (c) end
 * with a known script extension, and (d) are not already absolute are rewritten.
 *
 * @param {Record<string, unknown> | null | undefined} server
 * @param {string} destDir
 * @returns {number}
 */
function rewriteServerArgs(server, destDir) {
  if (!server || typeof server !== "object") return 0;
  const args = /** @type {unknown} */ (server.args);
  if (!Array.isArray(args)) return 0;
  let count = 0;
  const next = args.map((arg) => {
    if (typeof arg !== "string") return arg;
    if (arg.startsWith("-")) return arg;
    if (!hasScriptExtension(arg)) return arg;
    if (isAbsolute(arg)) return arg;
    count += 1;
    return join(destDir, arg);
  });
  if (count > 0) {
    /** @type {Record<string, unknown>} */ (server).args = next;
  }
  return count;
}

/**
 * Rewrite `<destDir>/mcp.json` so every relative script path in any `mcpServers[*].args`
 * resolves to an absolute path under `destDir`. Cursor launches MCP servers with cwd at
 * the user's home, so relative paths like `dist/mcp-server.mjs` would otherwise fail
 * with MODULE_NOT_FOUND. Safe on Windows: `path.join` uses the platform separator, and
 * JSON.stringify escapes backslashes.
 *
 * Idempotent: already-absolute paths are left untouched.
 *
 * @param {string} destDir
 * @returns {Promise<{ rewritten: number, path: string, present: boolean }>}
 */
export async function rewriteMcpAbsolutePaths(destDir) {
  const mcpPath = join(destDir, "mcp.json");
  let raw;
  try {
    raw = await readFile(mcpPath, "utf8");
  } catch {
    return { rewritten: 0, path: mcpPath, present: false };
  }
  const manifest = JSON.parse(raw);
  const servers = manifest?.mcpServers;
  if (!servers || typeof servers !== "object") {
    return { rewritten: 0, path: mcpPath, present: true };
  }
  let rewritten = 0;
  for (const name of Object.keys(servers)) {
    rewritten += rewriteServerArgs(servers[name], destDir);
  }
  if (rewritten > 0) {
    const body = `${JSON.stringify(manifest, null, 2)}\n`;
    await writeFile(mcpPath, body, "utf8");
  }
  return { rewritten, path: mcpPath, present: true };
}
