#!/usr/bin/env node
// @ts-check
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { regenerateOverview } from "./lib/gen-overview/index.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const overviewPath = resolve(pluginRoot, "assets/docs/paradius/OVERVIEW.md");

const args = process.argv.slice(2);
const hasWrite = args.includes("--write");
const hasCheck = args.includes("--check");

/** @returns {Promise<number>} */
async function main() {
  if (!hasWrite && !hasCheck) {
    process.stderr.write("usage: node scripts/gen-overview.mjs --write | --check\n");
    return 1;
  }
  const mode = hasWrite ? "write" : "check";
  const current = await readFile(overviewPath, "utf8");
  const regenerated = await regenerateOverview(current);
  if (mode === "write") {
    if (regenerated === current) {
      process.stdout.write("OVERVIEW.md already up to date\n");
      return 0;
    }
    await writeFile(overviewPath, regenerated, "utf8");
    process.stdout.write("OVERVIEW.md regenerated\n");
    return 0;
  }
  if (regenerated !== current) {
    process.stderr.write(
      "OVERVIEW.md is out of date. Run `pnpm gen:overview` or `pnpm gen:overview --write`.\n",
    );
    return 1;
  }
  process.stdout.write("OVERVIEW.md up to date\n");
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`gen-overview failed: ${err.stack ?? err}\n`);
    process.exit(2);
  },
);
