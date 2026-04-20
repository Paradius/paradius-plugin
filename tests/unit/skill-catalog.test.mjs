import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILLS_DIR = resolve(__dirname, "..", "..", "assets", "skills");
const AGENTS_DIR = resolve(__dirname, "..", "..", "assets", "agents");

const REQUIRED_SKILLS = [
  "using-plugin",
  "brainstorming",
  "writing-plans",
  "verification-before-completion",
  "requesting-code-review",
  "receiving-code-review",
  "systematic-debugging",
  "test-driven-development",
  "orchestrator",
  "executing-plans",
  "review-gates",
];

async function fileExists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

describe("skill catalog — process skills", () => {
  it("every required skill has a SKILL.md file", async () => {
    const missing = [];
    for (const s of REQUIRED_SKILLS) {
      const p = join(SKILLS_DIR, s, "SKILL.md");
      if (!(await fileExists(p))) missing.push(s);
    }
    assert.deepEqual(missing, [], `missing skills: ${missing.join(", ")}`);
  });

  it("every SKILL.md has frontmatter with name and description", async () => {
    for (const s of REQUIRED_SKILLS) {
      const body = await readFile(join(SKILLS_DIR, s, "SKILL.md"), "utf8");
      assert.match(body, /^---\n/, `${s}: missing frontmatter opener`);
      assert.match(body, /^name:\s*"?[-a-z0-9]+/m, `${s}: missing 'name:' in frontmatter`);
      assert.match(body, /^description:\s*/m, `${s}: missing 'description:' in frontmatter`);
    }
  });

  it("test-driven-development skill has companion testing-anti-patterns.md", async () => {
    const p = join(SKILLS_DIR, "test-driven-development", "testing-anti-patterns.md");
    assert.ok(await fileExists(p), "testing-anti-patterns.md companion file is required");
  });
});

describe("agent bodies — content quality", () => {
  it("no agent body is a pure TODO placeholder", async () => {
    const files = (await readdir(AGENTS_DIR)).filter((f) => f.endsWith(".md"));
    const todoOnly = [];
    for (const f of files) {
      const body = (await readFile(join(AGENTS_DIR, f), "utf8")).trim();
      if (/^TODO[:.\s]/i.test(body) && body.length < 200) {
        todoOnly.push(f);
      }
    }
    assert.deepEqual(
      todoOnly,
      [],
      `agent bodies that are pure TODO placeholders: ${todoOnly.join(", ")}`,
    );
  });

  it("every agent body has at least 400 chars of substantive content", async () => {
    const files = (await readdir(AGENTS_DIR)).filter((f) => f.endsWith(".md"));
    const thin = [];
    for (const f of files) {
      const body = (await readFile(join(AGENTS_DIR, f), "utf8")).trim();
      if (body.length < 400) thin.push(`${f} (${body.length} chars)`);
    }
    assert.deepEqual(thin, [], `thin agent bodies: ${thin.join(", ")}`);
  });
});
