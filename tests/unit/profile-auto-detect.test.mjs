import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { detectProfile } from "../../dist/config/workspace/profiles.mjs";

describe("profile auto-detect", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("env overrides auto: .simplrc + PARADIUS_PROFILE=core → env", async () => {
    await writeFile(join(workspace, ".simplrc"), "");
    const result = await detectProfile(workspace, { PARADIUS_PROFILE: "core" });
    assert.deepEqual(result, { profile: "core", source: "env" });
  });

  it("marker overrides auto: .simplrc + .paradius-profile core → marker", async () => {
    await writeFile(join(workspace, ".simplrc"), "");
    await writeFile(join(workspace, ".paradius-profile"), "core\n");
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "core", source: "marker" });
  });

  it("auto via .simplrc", async () => {
    await writeFile(join(workspace, ".simplrc"), "");
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "simpl", source: "auto" });
  });

  it("auto via package.json name simpl-foo", async () => {
    await writeFile(join(workspace, "package.json"), JSON.stringify({ name: "simpl-foo" }));
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "simpl", source: "auto" });
  });

  it("auto via dirname starting with simpl", async () => {
    const dir = join(tmpdir(), `simpl-ws-${Date.now()}`);
    await mkdir(dir, { recursive: true });
    try {
      assert.match(basename(dir), /^simpl(-|$)/);
      const result = await detectProfile(dir, {});
      assert.deepEqual(result, { profile: "simpl", source: "auto" });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("auto via Gradle Simpl marker", async () => {
    await writeFile(join(workspace, "settings.gradle.kts"), 'rootProject.name = "demo"\n');
    await writeFile(join(workspace, "build.gradle.kts"), "plugins { }\n");
    await mkdir(join(workspace, "app"), { recursive: true });
    await writeFile(join(workspace, "app", "build.gradle.kts"), 'group = "com.simplautomation"\n');
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "simpl", source: "auto" });
  });

  it("auto via Spring application yml name simpl-*", async () => {
    await mkdir(join(workspace, "src", "main", "resources"), { recursive: true });
    await writeFile(
      join(workspace, "src", "main", "resources", "application-prod.yml"),
      "spring:\n  application:\n    name: simpl-orders\n",
    );
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "simpl", source: "auto" });
  });

  it("empty repo → default core", async () => {
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "core", source: "default" });
  });

  it("invalid env falls through to default", async () => {
    const result = await detectProfile(workspace, { PARADIUS_PROFILE: "banana" });
    assert.deepEqual(result, { profile: "core", source: "default" });
  });
});
