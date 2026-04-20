import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

const IGNORE_PNPM_SCRIPTS = new Set([
  "install",
  "add",
  "run",
  "exec",
  "test",
  "build",
  "update",
  "why",
  "dlx",
]);

async function walkMarkdownFiles(root) {
  const out = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        await walk(p);
      } else if (e.isFile() && e.name.endsWith(".md")) {
        out.push(p);
      }
    }
  }
  await walk(root);
  return out;
}

test("every `pnpm <script>` in assets/docs/paradius and README exists in package.json scripts", async () => {
  const pkgRaw = await readFile(resolve(pluginRoot, "package.json"), "utf8");
  const { scripts } = JSON.parse(pkgRaw);
  const scriptNames = new Set(Object.keys(scripts));

  const unknown = [];
  const RE = /`pnpm ([a-z][a-z0-9:-]*)(?:\s|`)/g;

  const scanFile = async (abs, rel) => {
    const src = await readFile(abs, "utf8");
    for (const m of src.matchAll(RE)) {
      const name = m[1];
      if (IGNORE_PNPM_SCRIPTS.has(name)) continue;
      if (!scriptNames.has(name)) unknown.push(`${rel} → pnpm ${name}`);
    }
  };

  const docs = resolve(pluginRoot, "assets/docs/paradius");
  for (const abs of await walkMarkdownFiles(docs)) {
    await scanFile(abs, abs.slice(pluginRoot.length + 1));
  }

  const readme = resolve(pluginRoot, "README.md");
  try {
    await scanFile(readme, "README.md");
  } catch {
    /* optional */
  }

  assert.deepEqual(unknown, [], `unknown script references: ${unknown.join("; ")}`);
});
