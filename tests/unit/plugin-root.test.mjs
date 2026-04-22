import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import { findPluginRoot } from "../../dist/lib/plugin-root.mjs";

async function makeFakePluginRoot() {
  const root = await mkdtemp(join(tmpdir(), "plugin-root-"));
  await writeFile(join(root, ".paradius-plugin"), "paradius-cursor-plugin\n", "utf8");
  await mkdir(join(root, "dist"), { recursive: true });
  await mkdir(join(root, "src", "dispatcher"), { recursive: true });
  return root;
}

describe("findPluginRoot", () => {
  /** @type {string} */
  let fakeRoot;

  before(async () => {
    fakeRoot = await makeFakePluginRoot();
  });

  after(async () => {
    const { rm } = await import("node:fs/promises");
    await rm(fakeRoot, { recursive: true, force: true });
  });

  it("resolves from bundled dist/ location (one hop)", () => {
    const fakeBundledFile = pathToFileURL(join(fakeRoot, "dist", "mcp-server.mjs")).href;
    assert.equal(findPluginRoot(fakeBundledFile), fakeRoot);
  });

  it("resolves from source src/dispatcher/ location (two hops)", () => {
    const fakeSrcFile = pathToFileURL(join(fakeRoot, "src", "dispatcher", "session.ts")).href;
    assert.equal(findPluginRoot(fakeSrcFile), fakeRoot);
  });

  it("throws when no ancestor matches", async () => {
    const orphan = await mkdtemp(join(tmpdir(), "plugin-root-orphan-"));
    const orphanFile = pathToFileURL(join(orphan, "whatever.mjs")).href;
    assert.throws(() => findPluginRoot(orphanFile, 3), /Plugin root not found/);
    const { rm } = await import("node:fs/promises");
    await rm(orphan, { recursive: true, force: true });
  });

  it("honors maxHops and fails if root is too far", async () => {
    const nested = join(fakeRoot, "src", "dispatcher");
    const deepFile = pathToFileURL(join(nested, "deep.mjs")).href;
    assert.throws(() => findPluginRoot(deepFile, 1), /Plugin root not found/);
  });
});
