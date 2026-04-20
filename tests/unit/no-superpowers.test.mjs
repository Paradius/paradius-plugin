import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, "..", "..");
const ASSETS_DIR = resolve(PLUGIN_ROOT, "assets");

/**
 * Ghost skills: names that appeared in the plugin's skill/agent bodies but
 * never had a corresponding SKILL.md under `assets/skills/` in Paradius.
 * They are Superpowers-specific skills. They must not be referenced.
 */
const FORBIDDEN_SKILL_REFERENCES = [
  "superpowers:code-reviewer",
  "superpowers:test-driven-development",
  "superpowers:verification-before-completion",
  "superpowers:brainstorming",
  "superpowers:executing-plans",
  "superpowers:writing-plans",
  "subagent-driven-development",
  "dispatching-parallel-agents",
  "continue-plan",
  "document-mode",
  "session-management",
  "using-superpowers",
  "using-git-worktrees",
  "finishing-a-development-branch",
];

/**
 * Standalone tokens that indicate a cross-pollination from Superpowers/Compound.
 */
const FORBIDDEN_TOKENS = [/\bsuperpowers\b/i, /\bSuperpowers\b/];

async function collectMarkdownFiles(root) {
  const files = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) stack.push(p);
      else if (entry.isFile() && entry.name.endsWith(".md")) files.push(p);
    }
  }
  return files;
}

describe("no Superpowers ghosts in Paradius assets", () => {
  it("no asset markdown file contains the word 'superpowers'", async () => {
    const files = await collectMarkdownFiles(ASSETS_DIR);
    const offenders = [];
    for (const file of files) {
      const body = await readFile(file, "utf8");
      for (const pattern of FORBIDDEN_TOKENS) {
        if (pattern.test(body)) {
          offenders.push(`${relative(PLUGIN_ROOT, file)} matched ${pattern}`);
          break;
        }
      }
    }
    assert.deepEqual(
      offenders,
      [],
      `assets must not reference 'superpowers':\n${offenders.join("\n")}`,
    );
  });

  it("no asset markdown file references ghost skill names", async () => {
    const files = await collectMarkdownFiles(ASSETS_DIR);
    const offenders = [];
    for (const file of files) {
      const body = await readFile(file, "utf8");
      for (const ghost of FORBIDDEN_SKILL_REFERENCES) {
        if (body.includes(ghost)) {
          offenders.push(`${relative(PLUGIN_ROOT, file)} references '${ghost}'`);
        }
      }
    }
    assert.deepEqual(
      offenders,
      [],
      `assets must not reference ghost skills:\n${offenders.join("\n")}`,
    );
  });
});
