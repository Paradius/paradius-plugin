import { homedir } from "node:os";
import { join } from "node:path";

/** Default Cursor local plugin path; respects `PARADIUS_INSTALL_DIR`. */
export function resolveInstallDestDir() {
  const override = process.env.PARADIUS_INSTALL_DIR;
  if (override && override.length > 0) return override;
  const home = homedir();
  if (!home || home.length === 0) {
    throw new Error(
      "paradius install: os.homedir() is empty. Set PARADIUS_INSTALL_DIR to an absolute path.",
    );
  }
  return join(home, ".cursor", "plugins", "local", "paradius-cursor-plugin");
}
