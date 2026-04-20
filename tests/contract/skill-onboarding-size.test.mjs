import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const skillPath = resolve(pluginRoot, "assets/skills/using-plugin/SKILL.md");

test("using-plugin SKILL.md is ≤120 lines", async () => {
  const src = await readFile(skillPath, "utf8");
  const lines = src.split("\n").length;
  assert.ok(lines <= 120, `SKILL.md is ${lines} lines; cap is 120. Move content to references/`);
});

test("using-plugin has a references/ directory with >=2 files", async () => {
  const refs = await readdir(resolve(pluginRoot, "assets/skills/using-plugin/references"));
  const md = refs.filter((f) => f.endsWith(".md"));
  assert.ok(md.length >= 2);
});
