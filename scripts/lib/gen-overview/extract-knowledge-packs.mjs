// @ts-check
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const packRoot = resolve(pluginRoot, "assets/docs/paradius");

/**
 * @typedef {Object} KnowledgePack
 * @property {string} name
 * @property {number} miniGuideCount
 * @property {string[]} files
 * @property {boolean} hasIndex
 * @property {boolean} hasOverview
 */

const INDEX_FILES = new Set(["_index.md", "OVERVIEW.md"]);

/** @returns {Promise<KnowledgePack[]>} */
export async function extractKnowledgePacks() {
  const entries = await readdir(packRoot, { withFileTypes: true });
  /** @type {KnowledgePack[]} */
  const packs = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const dir = resolve(packRoot, e.name);
    const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
    const hasIndex = files.includes("_index.md");
    const hasOverview = files.includes("OVERVIEW.md");
    const miniGuides = files.filter((f) => !INDEX_FILES.has(f));
    packs.push({
      name: e.name,
      miniGuideCount: miniGuides.length,
      files: miniGuides,
      hasIndex,
      hasOverview,
    });
  }
  packs.sort((a, b) => a.name.localeCompare(b.name));
  return packs;
}
