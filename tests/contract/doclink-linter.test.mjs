import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const srcRoot = resolve(pluginRoot, "src");

const LINK_RE = /\{@link\s+(\.?\.?\/[^\s}]+)\s*\}/g;

/**
 * @param {string} dir
 * @returns {AsyncGenerator<string>}
 */
async function* walkTsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = resolve(dir, e.name);
    if (e.isDirectory()) yield* walkTsFiles(p);
    else if (e.name.endsWith(".ts")) yield p;
  }
}

test("every {@link ./...} doclink resolves to an existing file", async () => {
  /** @type {string[]} */
  const broken = [];
  for await (const abs of walkTsFiles(srcRoot)) {
    const f = abs.slice(srcRoot.length + 1);
    const src = await readFile(abs, "utf8");
    for (const m of src.matchAll(LINK_RE)) {
      const raw = m[1].replace(/\.js$/, ".ts");
      const candidate = resolve(dirname(abs), raw);
      try {
        await access(candidate);
      } catch {
        broken.push(`${f}: unresolved {@link ${m[1]}}`);
      }
    }
  }
  assert.deepEqual(broken, [], broken.join("\n"));
});
