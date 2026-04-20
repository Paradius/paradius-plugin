import assert from "node:assert/strict";
import { glob, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

const NAMES = /\b(Gabriel|Pedrito)\b/;

async function scanScope(root, patterns) {
  const offenders = [];
  for (const p of patterns) {
    for await (const rel of glob(p, { cwd: root })) {
      const abs = resolve(root, rel);
      const src = await readFile(abs, "utf8");
      if (NAMES.test(src)) {
        const lineIdx = src.split(NAMES)[0].split("\n").length;
        offenders.push(`${rel}:${lineIdx}`);
      }
    }
  }
  return offenders;
}

test("no 'Gabriel' or 'Pedrito' in docs", async () => {
  const root = resolve(pluginRoot, "assets/docs/paradius");
  const offenders = await scanScope(root, ["**/*.md"]);
  assert.deepEqual(offenders, []);
});

test("no 'Gabriel' or 'Pedrito' in rules", async () => {
  const root = resolve(pluginRoot, "assets/rules");
  const offenders = await scanScope(root, ["**/*.mdc"]);
  assert.deepEqual(offenders, []);
});

test("no personal names in enforcement strings (src/lib/**)", async () => {
  const root = resolve(pluginRoot, "src/lib");
  const offenders = [];
  for await (const rel of glob("**/*.ts", { cwd: root })) {
    const src = await readFile(resolve(root, rel), "utf8");
    if (NAMES.test(src)) offenders.push(rel);
  }
  assert.deepEqual(offenders, []);
});
