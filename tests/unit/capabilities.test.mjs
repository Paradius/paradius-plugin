import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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

  it("result is frozen (defensive against downstream mutation)", async () => {
    const flags = await detectCapabilities(workspace);
    assert.ok(Object.isFrozen(flags));
  });
});
