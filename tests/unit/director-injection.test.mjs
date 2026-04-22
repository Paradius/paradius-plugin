import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { loadDirectorInjection } from "../../dist/lib/director-injection.mjs";

describe("loadDirectorInjection", () => {
  /** @type {string} */
  let root;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-director-"));
    await mkdir(join(root, "skills", "using-plugin"), { recursive: true });
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("wraps SKILL.md in the <EXTREMELY_IMPORTANT> fence", async () => {
    await writeFile(
      join(root, "skills", "using-plugin", "SKILL.md"),
      "---\nname: using-plugin\n---\n\nBody line one.\n",
      "utf8",
    );
    const block = await loadDirectorInjection(root);
    assert.match(block, /^<EXTREMELY_IMPORTANT>/);
    assert.match(block, /<\/EXTREMELY_IMPORTANT>$/);
    assert.match(block, /using-plugin/);
    assert.match(block, /Body line one\./);
  });

  it("trims trailing whitespace from the skill body", async () => {
    await writeFile(
      join(root, "skills", "using-plugin", "SKILL.md"),
      "# Skill\n\nContent here\n\n\n\n",
      "utf8",
    );
    const block = await loadDirectorInjection(root);
    assert.ok(!block.includes("\n\n</EXTREMELY_IMPORTANT>"));
    assert.ok(block.includes("Content here\n</EXTREMELY_IMPORTANT>"));
  });

  it("throws when the skill file is missing (caller must catch)", async () => {
    await assert.rejects(loadDirectorInjection(root), /ENOENT/);
  });
});
