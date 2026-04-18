#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { copyPlugin, setExecutableBits } from "./lib/copy-plugin.mjs";
import { resolveInstallDestDir } from "./lib/install-dest.mjs";

async function main() {
  const sourceDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const destDir = resolveInstallDestDir();

  console.log(`paradius install: ${sourceDir} → ${destDir}`);
  const result = await copyPlugin({ sourceDir, destDir });
  await setExecutableBits(destDir);
  console.log(
    `paradius install: ${result.copied} copied, ${result.removed} removed (${result.durationMs}ms)`,
  );
}

main().catch((err) => {
  console.error(
    `paradius install failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
  );
  process.exitCode = 1;
});
