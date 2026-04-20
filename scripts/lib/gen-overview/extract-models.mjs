// @ts-check
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const url = new URL(`file://${pluginRoot}/dist/config/workspace/models.mjs`);

/**
 * @typedef {Object} ModelsSnapshot
 * @property {string[]} aliases
 * @property {Record<string, string>} ids
 * @property {number} aliasCount
 */

/** @returns {Promise<ModelsSnapshot>} */
export async function extractModels() {
  const mod = /** @type {{ CLI_MODEL_IDS: Record<string, string> }} */ (await import(url.href));
  const ids = { ...mod.CLI_MODEL_IDS };
  const aliases = Object.keys(ids).sort();
  return { aliases, ids, aliasCount: aliases.length };
}
