import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** `--dest <dir>` wins over `PARADIUS_INSTALL_DIR` for non-interactive installs. */
export function resolveInstallDestDirFromArgv(argv = process.argv) {
  const i = argv.indexOf("--dest");
  if (i >= 0 && argv[i + 1]) return resolve(argv[i + 1]);
  return null;
}

/** Default Cursor local plugin path; respects `PARADIUS_INSTALL_DIR`. */
export function resolveInstallDestDir() {
  const fromArgv = resolveInstallDestDirFromArgv();
  if (fromArgv) return fromArgv;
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
