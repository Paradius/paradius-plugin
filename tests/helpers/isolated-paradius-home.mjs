import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Points PARADIUS_ACTIVE_SESSION_ROOT at a fresh temp directory so active-session
 * registry I/O does not touch the real ~/.paradius. Call restore() to delete
 * the directory and restore the previous env (required so other tests in the
 * same process see the original value).
 */
export async function installIsolatedParadiusRegistry() {
  const previous = process.env.PARADIUS_ACTIVE_SESSION_ROOT;
  const root = await mkdtemp(join(tmpdir(), "paradius-test-"));
  process.env.PARADIUS_ACTIVE_SESSION_ROOT = root;
  async function restore() {
    if (previous === undefined) {
      Reflect.deleteProperty(process.env, "PARADIUS_ACTIVE_SESSION_ROOT");
    } else {
      process.env.PARADIUS_ACTIVE_SESSION_ROOT = previous;
    }
    await rm(root, { recursive: true, force: true });
  }
  return { root, restore };
}
