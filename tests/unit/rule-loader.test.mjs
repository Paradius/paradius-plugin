import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { loadRules, stripFrontmatter } from "../../dist/lib/rule-loader.mjs";

describe("stripFrontmatter", () => {
  it("removes yaml frontmatter and leading blank lines", () => {
    const input = `---
description: "x"
alwaysApply: true
---

# Body

Lorem ipsum.`;
    const out = stripFrontmatter(input);
    assert.equal(out.startsWith("# Body"), true);
    assert.equal(out.includes("description"), false);
  });

  it("returns content unchanged when no frontmatter", () => {
    const input = "# Body only\n\nno frontmatter here.";
    assert.equal(stripFrontmatter(input), input);
  });

  it("preserves content when frontmatter is malformed (no closing fence)", () => {
    const input = "---\ndescription: broken\n\n# Body";
    assert.equal(stripFrontmatter(input), input);
  });

  it("handles empty body after frontmatter", () => {
    const input = `---
description: "x"
---
`;
    assert.equal(stripFrontmatter(input).trim(), "");
  });

  it("does not touch triple-dash inside body", () => {
    const input = "# Title\n\nHere is a rule:\n\n---\n\nmore text.";
    assert.equal(stripFrontmatter(input), input);
  });
});

describe("loadRules", () => {
  let root;
  let assetsRulesDir;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-rules-"));
    assetsRulesDir = join(root, "rules");
    await mkdir(join(assetsRulesDir, "core"), { recursive: true });
    await mkdir(join(assetsRulesDir, "flutter"), { recursive: true });
    await mkdir(join(assetsRulesDir, "simpl"), { recursive: true });
    await writeFile(join(assetsRulesDir, "core", "a.mdc"), "CORE", "utf8");
    await writeFile(join(assetsRulesDir, "flutter", "a.mdc"), "FLUTTER", "utf8");
    await writeFile(join(assetsRulesDir, "simpl", "a.mdc"), "SIMPL", "utf8");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("loads only core when tokens=[core] on executor tier", async () => {
    const text = await loadRules({
      tokens: ["core"],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: false },
      tier: "executor",
    });
    assert.equal(text, "CORE");
  });

  it("includes optional capability rules when active", async () => {
    const text = await loadRules({
      tokens: ["core", "flutter?"],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: true },
      tier: "executor",
    });
    assert.equal(text, "CORE\n\nFLUTTER");
  });

  it("skips optional capability rules when inactive", async () => {
    const text = await loadRules({
      tokens: ["core", "flutter?"],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: false },
      tier: "executor",
    });
    assert.equal(text, "CORE");
  });

  it("throws for required missing capability", async () => {
    await assert.rejects(
      () =>
        loadRules({
          tokens: ["flutter"],
          assetsDir: assetsRulesDir,
          profile: "core",
          capabilities: { flutter: false },
          tier: "executor",
        }),
      /workspace lacks it/,
    );
  });

  it("returns empty string when no tokens", async () => {
    const text = await loadRules({
      tokens: [],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: true },
      tier: "executor",
    });
    assert.equal(text, "");
  });

  it("returns empty string when selected folder has no .mdc files", async () => {
    await rm(join(assetsRulesDir, "core"), { recursive: true, force: true });
    await mkdir(join(assetsRulesDir, "core"), { recursive: true });
    const text = await loadRules({
      tokens: ["core"],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: true },
      tier: "executor",
    });
    assert.equal(text, "");
  });
});
