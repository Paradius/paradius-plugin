#!/usr/bin/env node
// @ts-check
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { readInstallState } from "./lib/install-state.mjs";

/**
 * @param {{ installDir: string, devRepo: string }} opts
 * @returns {Promise<number>}
 */
export async function rollback(opts) {
  const state = await readInstallState(opts.installDir);
  if (state.kind === "absent" || state.kind === "corrupt") {
    process.stderr.write(`[rollback] cannot rollback: install-state ${state.kind}\n`);
    return 1;
  }
  const prev = state.data.previous_sha;
  if (prev === null || prev === undefined) {
    process.stderr.write(
      "[rollback] cannot rollback: previous_sha is null (this was the first install)\n",
    );
    return 1;
  }
  const co = spawnSync("git", ["-C", opts.devRepo, "checkout", prev], { stdio: "inherit" });
  if (co.status !== 0) return co.status ?? 1;
  const installScript = resolve(opts.devRepo, "scripts/paradius-install.mjs");
  const install = spawnSync(process.execPath, [installScript, "--dest", opts.installDir], {
    stdio: "inherit",
    env: { ...process.env, PARADIUS_INSTALL_DIR: opts.installDir },
  });
  return install.status ?? 1;
}
