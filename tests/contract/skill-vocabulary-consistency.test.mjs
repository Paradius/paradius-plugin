import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const FORBIDDEN = [
  "trivial",
  "straightforward",
  "simple",
  "quick",
  "easy",
  "minor",
  "single",
  "just",
  "only",
];

async function load(rel) {
  return await readFile(resolve(pluginRoot, rel), "utf8");
}

function isDefinitionLine(line) {
  return /The words\b/i.test(line) && /are FORBIDDEN/i.test(line);
}

test("using-plugin SKILL.md does not use forbidden words it prohibits", async () => {
  const src = await load("assets/skills/using-plugin/SKILL.md");
  const offenders = [];
  for (const word of FORBIDDEN) {
    const re = new RegExp(`\\b${word}\\b`, "i");
    const match = src.match(re);
    if (match) {
      const line = src.slice(0, match.index).split("\n").length;
      offenders.push(`${word} at SKILL.md line ${line}`);
    }
  }
  assert.deepEqual(offenders, [], `forbidden words used: ${offenders.join("; ")}`);
});

test("forbidden-vocabulary.md examples do NOT use forbidden words", async () => {
  const src = await load("assets/skills/using-plugin/references/forbidden-vocabulary.md");
  const hits = [];
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes("`")) continue;
    if (isDefinitionLine(line)) continue;
    for (const word of FORBIDDEN) {
      if (new RegExp(`\\b${word}\\b`, "i").test(line)) {
        hits.push(`${word} at line ${i + 1}: "${line.trim().slice(0, 80)}"`);
      }
    }
  }
  assert.deepEqual(hits, [], `examples use forbidden words: ${hits.join("; ")}`);
});
