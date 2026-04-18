#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "./build.mjs";
import { copyPlugin, setExecutableBits } from "./lib/copy-plugin.mjs";
import { resolveInstallDestDir } from "./lib/install-dest.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const destDir = resolveInstallDestDir();

let syncing = false;
let pending = false;

async function resync() {
  if (syncing) {
    pending = true;
    return;
  }
  syncing = true;
  try {
    const { copied, removed, durationMs } = await copyPlugin({
      sourceDir: pluginRoot,
      destDir,
    });
    await setExecutableBits(destDir);
    console.log(`paradius dev: sync ${copied}c/${removed}d (${durationMs}ms)`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`paradius dev: sync failed: ${msg}`);
  } finally {
    syncing = false;
    if (pending) {
      pending = false;
      void resync();
    }
  }
}

let resyncTimer = null;
function scheduleResync() {
  if (resyncTimer) clearTimeout(resyncTimer);
  resyncTimer = setTimeout(() => {
    resyncTimer = null;
    void resync();
  }, 100);
}

async function main() {
  console.log("paradius dev: starting watch + install sync");
  await buildAll({
    watch: true,
    onRebuild: () => {
      scheduleResync();
    },
  });
}

main().catch((err) => {
  console.error(
    `paradius dev failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
  );
  process.exitCode = 1;
});
