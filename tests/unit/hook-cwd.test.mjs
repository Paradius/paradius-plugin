import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resolveHookCwd } from "../../dist/lib/hook-cwd.mjs";

describe("resolveHookCwd", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-hook-cwd-"));
    await mkdir(join(root, ".cursor"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("prefers PARADIUS_CWD env over any stdin", async () => {
    const result = await resolveHookCwd(
      { workspace_roots: ["/ignored"], cwd: "/ignored/too" },
      { PARADIUS_CWD: root },
    );
    assert.equal(result.cwd, root);
    assert.equal(result.source, "PARADIUS_CWD");
  });

  it("extracts workspace_roots[0] when Cursor sends the stdin envelope", async () => {
    const result = await resolveHookCwd({ workspace_roots: [root] }, {});
    assert.equal(result.cwd, root);
    assert.equal(result.source, "stdin_workspace_roots");
  });

  it("falls back to stdin.cwd when workspace_roots is missing", async () => {
    const result = await resolveHookCwd({ cwd: root }, {});
    assert.equal(result.cwd, root);
    assert.equal(result.source, "stdin_cwd");
  });

  it("returns a valid result when stdin is null/undefined (no throw)", async () => {
    const result = await resolveHookCwd(null, { HOME: "/nonexistent-home" });
    assert.ok(typeof result.cwd === "string" && result.cwd.length > 0);
    assert.ok(Array.isArray(result.tried));
  });

  it("returns a valid result when stdin is not an object", async () => {
    const result = await resolveHookCwd("hello", { HOME: "/nonexistent-home" });
    assert.ok(typeof result.cwd === "string" && result.cwd.length > 0);
  });
});
