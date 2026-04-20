import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const childScript = join(__dirname, "chaos-lifecycle-child.mjs");

/**
 * Runs the chaos child; it kills itself with SIGKILL at the requested checkpoint.
 * @returns {Promise<number | null>} null if SIGKILL, else exit code
 */
export function spawnAndKillAt(cwd, checkpoint) {
  return new Promise((resolvePromise) => {
    const child = spawn(process.execPath, [childScript, cwd, checkpoint], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", () => {
      /* drain */
    });
    child.stderr.on("data", () => {
      /* drain */
    });
    child.on("exit", (code, signal) => {
      if (signal === "SIGKILL") {
        resolvePromise(null);
        return;
      }
      resolvePromise(code ?? 0);
    });
  });
}
