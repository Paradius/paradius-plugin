import { homedir } from "node:os";
import { join } from "node:path";

export const PLUGIN_NAME = "paradius-cursor-plugin";

/**
 * Cursor installs local plugins under `~/.cursor/plugins/local/<plugin-name>/`.
 * `paradius-install` writes `.paradius-install-state.json` there, NOT in the
 * user's workspace. Anything that needs to read install state must resolve to
 * this directory rather than `process.cwd()` or the workspace root.
 */
export function defaultInstallDir(home: string = homedir()): string {
  return join(home, ".cursor", "plugins", "local", PLUGIN_NAME);
}

/**
 * Resolve the install directory honoring `PARADIUS_INSTALL_DIR` (used by tests
 * and power users). Falls back to the canonical Cursor location.
 */
export function resolveInstallDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.PARADIUS_INSTALL_DIR?.trim();
  if (override && override.length > 0) return override;
  return defaultInstallDir(env.HOME?.trim() || homedir());
}
