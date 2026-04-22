import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Locates the plugin root (the directory containing `agents/`, `rules/`, and
 * `package.json`) starting from a file URL and walking up the tree.
 *
 * Needed because esbuild bundles the dispatcher into `dist/mcp-server.mjs`, so
 * the compile-time relative hop from `src/dispatcher/session.ts` (two levels up
 * = plugin root) is wrong at runtime (one level up = plugin root). Hard-coding
 * either form breaks the other. Walking up anchored on known plugin-root
 * markers works for both bundled and source-mode execution.
 *
 * Throws when no candidate matches — failing fast is better than returning a
 * wrong path that manifests later as "missing agent md".
 */
export function findPluginRoot(fromUrl: string, maxHops = 6): string {
  let dir = dirname(fileURLToPath(fromUrl));
  for (let i = 0; i < maxHops; i += 1) {
    if (isPluginRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`Plugin root not found from ${fromUrl} (walked ${maxHops} levels).`);
}

/**
 * Identity breadcrumb at the plugin root. A single unique marker is safer than
 * heuristic matching on `package.json`+`agents`+`rules` because any monorepo
 * that happens to share those names (unlikely but not impossible) would fool
 * the walk-up. The marker is an empty-ish file we control.
 */
const PLUGIN_ROOT_MARKER = ".paradius-plugin";

function isPluginRoot(dir: string): boolean {
  return existsSync(join(dir, PLUGIN_ROOT_MARKER));
}
