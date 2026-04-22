import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { ensureSessionScaffold } from "../../dist/lib/session-scaffold.mjs";

describe("ensureSessionScaffold", () => {
  /** @type {string} */
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-scaffold-"));
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("creates the four scaffold subdirs", async () => {
    await ensureSessionScaffold(cwd);
    for (const sub of ["breadcrumbs", "attachments", "bypass", "logs"]) {
      const info = await stat(join(cwd, ".cursor-session", sub));
      assert.ok(info.isDirectory(), `${sub} should be a dir`);
    }
  });

  it("appends .cursor-session/ to .gitignore on first run", async () => {
    const res = await ensureSessionScaffold(cwd);
    assert.equal(res.patchedGitignore, true);
    const body = await readFile(join(cwd, ".gitignore"), "utf8");
    assert.match(body, /^\.cursor-session\/$/m);
  });

  it("does not double-add the gitignore line on subsequent runs", async () => {
    await ensureSessionScaffold(cwd);
    const second = await ensureSessionScaffold(cwd);
    assert.equal(second.patchedGitignore, false);
    const body = await readFile(join(cwd, ".gitignore"), "utf8");
    const matches = body.match(/^\.cursor-session\/$/gm) ?? [];
    assert.equal(matches.length, 1);
  });

  it("preserves an existing .gitignore entry even with surrounding whitespace", async () => {
    await writeFile(join(cwd, ".gitignore"), "node_modules\n  .cursor-session/  \n", "utf8");
    const res = await ensureSessionScaffold(cwd);
    assert.equal(res.patchedGitignore, false);
    const body = await readFile(join(cwd, ".gitignore"), "utf8");
    assert.equal(body.split("\n").filter((l) => l.trim() === ".cursor-session/").length, 1);
  });

  it("handles missing .gitignore by creating it", async () => {
    const res = await ensureSessionScaffold(cwd);
    assert.equal(res.patchedGitignore, true);
    const body = await readFile(join(cwd, ".gitignore"), "utf8");
    assert.equal(body, ".cursor-session/\n");
  });

  it("is idempotent: running three times lands on the same state", async () => {
    await ensureSessionScaffold(cwd);
    await ensureSessionScaffold(cwd);
    await ensureSessionScaffold(cwd);
    const body = await readFile(join(cwd, ".gitignore"), "utf8");
    assert.equal(body.split("\n").filter((l) => l.trim() === ".cursor-session/").length, 1);
    for (const sub of ["breadcrumbs", "attachments", "bypass", "logs"]) {
      const info = await stat(join(cwd, ".cursor-session", sub));
      assert.ok(info.isDirectory());
    }
  });
});
