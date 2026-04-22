import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  CAPABILITIES,
  detectCapabilities,
  isFlutterWorkspace,
} from "../../dist/config/workspace/capabilities.mjs";

describe("CAPABILITIES registry", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-capabilities-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("detectCapabilities reports every registered detector", async () => {
    const flags = await detectCapabilities(workspace);
    for (const name of Object.keys(CAPABILITIES)) {
      assert.ok(name in flags, `capability "${name}" missing from detectCapabilities output`);
    }
  });

  it("flutter=true when pubspec.yaml exists", async () => {
    await writeFile(join(workspace, "pubspec.yaml"), "name: demo\n");
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.flutter, true);
    assert.equal(await isFlutterWorkspace(workspace), true);
  });

  it("flutter=false when pubspec.yaml is absent", async () => {
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.flutter, false);
    assert.equal(await isFlutterWorkspace(workspace), false);
  });

  it("flutter=true when pubspec.yaml lives in a submodule (monorepo layout)", async () => {
    // Mirrors simpl/ui/ui/flo/pubspec.yaml: no pubspec at workspace root, only
    // inside a nested Flutter module. Single-level detection was the bug.
    const submodule = join(workspace, "flo");
    await mkdir(submodule, { recursive: true });
    await writeFile(join(submodule, "pubspec.yaml"), "name: flo\n");
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.flutter, true);
    assert.equal(await isFlutterWorkspace(workspace), true);
  });

  it("flutter=true when pubspec.yaml lives at scan-depth 3", async () => {
    const deep = join(workspace, "a", "b", "c");
    await mkdir(deep, { recursive: true });
    await writeFile(join(deep, "pubspec.yaml"), "name: deep\n");
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.flutter, true);
  });

  it("flutter=false when pubspec.yaml lives beyond scan depth", async () => {
    const tooDeep = join(workspace, "a", "b", "c", "d", "e");
    await mkdir(tooDeep, { recursive: true });
    await writeFile(join(tooDeep, "pubspec.yaml"), "name: too-deep\n");
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.flutter, false);
  });

  it("flutter=false when pubspec.yaml lives inside an ignored directory", async () => {
    const inBuild = join(workspace, "build", "generated");
    await mkdir(inBuild, { recursive: true });
    await writeFile(join(inBuild, "pubspec.yaml"), "name: generated\n");
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.flutter, false);
  });

  it("result is frozen (defensive against downstream mutation)", async () => {
    const flags = await detectCapabilities(workspace);
    assert.ok(Object.isFrozen(flags));
  });
});
