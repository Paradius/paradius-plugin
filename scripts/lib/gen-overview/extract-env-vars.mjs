// @ts-check
import { readFile, readdir } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const distRoot = resolve(pluginRoot, "dist");

/** Matches process.env.PARADIUS_* and env.PARADIUS_* (e.g. analytics parsePort). */
const ENV_RE = /\b(?:process\.env|env)\.(PARADIUS_[A-Z0-9_]+)\b/g;

/**
 * @typedef {Object} EnvVar
 * @property {string} name
 * @property {string[]} readers - dist-relative paths
 */

/**
 * @param {string} dir
 * @returns {AsyncGenerator<string>}
 */
async function* walkMjsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = resolve(dir, e.name);
    if (e.isDirectory()) yield* walkMjsFiles(p);
    else if (e.name.endsWith(".mjs")) yield p;
  }
}

/** @returns {Promise<EnvVar[]>} */
export async function extractEnvVars() {
  /** @type {Map<string, Set<string>>} */
  const map = new Map();
  for await (const abs of walkMjsFiles(distRoot)) {
    const src = await readFile(abs, "utf8");
    const rel = `dist/${relative(distRoot, abs).split("\\").join("/")}`;
    for (const m of src.matchAll(ENV_RE)) {
      const name = m[1];
      let set = map.get(name);
      if (!set) {
        set = new Set();
        map.set(name, set);
      }
      set.add(rel);
    }
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, readers]) => ({ name, readers: [...readers].sort() }));
}
