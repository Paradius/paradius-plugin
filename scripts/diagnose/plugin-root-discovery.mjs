import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * The dispatcher must resolve `agents/<role>.md` via `findPluginRoot` walk-up from the bundle.
 *
 * Root cause history: esbuild bundles `src/dispatcher/session.ts` into
 * `dist/mcp-server.mjs`, collapsing the source 2-hop parent climb into a
 * 1-hop climb. Hard-coded `new URL("../..", import.meta.url)` jumped past
 * the install root and caused "missing agent md" in live chat.
 *
 * Evidence of the fix:
 *   1. The `.paradius-plugin` breadcrumb exists at the install root.
 *   2. `findPluginRoot` from `dist/lib/plugin-root.mjs` resolves the bundled
 *      `dist/mcp-server.mjs` back to the install root.
 *   3. The canonical agent markdown (`agents/explore.md`) is readable from
 *      the resolved root.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "plugin-root-discovery",
    title: "Dispatcher resolves plugin root via walk-up (not fragile relative hops)",
    severity: /** @type {const} */ ("P0"),
  };

  const installDir = ctx.installDir;
  const markerPath = join(installDir, ".paradius-plugin");
  let markerFound;
  try {
    await access(markerPath);
    markerFound = true;
  } catch {
    markerFound = false;
  }

  let finderModuleOk = false;
  let resolved = null;
  let resolveError = null;
  try {
    const modUrl = pathToFileURL(join(installDir, "dist", "lib", "plugin-root.mjs")).href;
    const mod = await import(modUrl);
    finderModuleOk = typeof mod.findPluginRoot === "function";
    if (finderModuleOk) {
      const bundledUrl = pathToFileURL(join(installDir, "dist", "mcp-server.mjs")).href;
      resolved = mod.findPluginRoot(bundledUrl);
    }
  } catch (err) {
    resolveError = err instanceof Error ? err.message : String(err);
  }

  let exploreMdReadable = false;
  if (resolved) {
    try {
      await readFile(join(resolved, "agents", "explore.md"), "utf8");
      exploreMdReadable = true;
    } catch {
      exploreMdReadable = false;
    }
  }

  const ok = markerFound && finderModuleOk && resolved === installDir && exploreMdReadable;

  const summary = ok
    ? "walk-up resolves bundled mcp-server.mjs to install root; agents/explore.md is readable"
    : !markerFound
      ? "missing `.paradius-plugin` marker at install root — copy-plugin step skipped it?"
      : !finderModuleOk
        ? "findPluginRoot not exported from dist/lib/plugin-root.mjs — build dropped the module"
        : resolved !== installDir
          ? `walk-up returned ${resolved} (expected ${installDir})`
          : "walk-up ok but agents/explore.md is unreadable — install is incomplete";

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary,
    evidence: {
      installDir,
      markerFound,
      finderModuleOk,
      resolved,
      exploreMdReadable,
      resolveError,
    },
    nextStep: ok
      ? "None."
      : "Rebuild & reinstall (`pnpm build && pnpm paradius-install`). If it recurs, check scripts/lib/copy-plugin.mjs EXCLUDE_FILES — the `.paradius-plugin` breadcrumb must ship with the mirror.",
  });
}
