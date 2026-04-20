// @ts-check
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));

/** @returns {Promise<{ scripts: Record<string, string> }>} */
export async function extractScripts() {
  const raw = await readFile(resolve(pluginRoot, "package.json"), "utf8");
  const pkg = /** @type {{ scripts: Record<string, string> }} */ (JSON.parse(raw));
  return { scripts: { ...pkg.scripts } };
}
