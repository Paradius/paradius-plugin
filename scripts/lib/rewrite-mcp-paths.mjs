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

/**
 * Write `env.PARADIUS_DEV_REPO = sourceDir` into every `mcpServers[*].env` entry of
 * `<destDir>/mcp.json`. Without this, the MCP server spawned by Cursor has no way of
 * locating the dev-repo checkout and `plugin-updater` falls through to an SSH clone of
 * the upstream (which fails on machines without SSH credentials / known_hosts for the
 * paradius org). Setting it here makes the installed plugin self-sufficient: every
 * `pnpm paradius-install` pins the installed manifest to the exact checkout it was run
 * from.
 *
 * Idempotent: writes only if the value would change.
 *
 * @param {string} destDir
 * @param {string} sourceDir Absolute path to the dev-repo checkout being installed from.
 * @returns {Promise<{ updated: number, path: string, present: boolean }>}
 */
export async function writeMcpDevRepoEnv(destDir, sourceDir) {
  if (!isAbsolute(sourceDir)) {
    throw new Error(`writeMcpDevRepoEnv: sourceDir must be absolute, got ${sourceDir}`);
  }
  const mcpPath = join(destDir, "mcp.json");
  let raw;
  try {
    raw = await readFile(mcpPath, "utf8");
  } catch {
    return { updated: 0, path: mcpPath, present: false };
  }
  const manifest = JSON.parse(raw);
  const servers = manifest?.mcpServers;
  if (!servers || typeof servers !== "object") {
    return { updated: 0, path: mcpPath, present: true };
  }
  let updated = 0;
  for (const name of Object.keys(servers)) {
    const server = /** @type {Record<string, unknown>} */ (servers[name]);
    if (!server || typeof server !== "object") continue;
    const existing = server.env;
    const envObj =
      existing && typeof existing === "object" && !Array.isArray(existing)
        ? /** @type {Record<string, unknown>} */ (existing)
        : {};
    if (envObj.PARADIUS_DEV_REPO !== sourceDir) {
      envObj.PARADIUS_DEV_REPO = sourceDir;
      server.env = envObj;
      updated += 1;
    }
  }
  if (updated > 0) {
    const body = `${JSON.stringify(manifest, null, 2)}\n`;
    await writeFile(mcpPath, body, "utf8");
  }
  return { updated, path: mcpPath, present: true };
}
