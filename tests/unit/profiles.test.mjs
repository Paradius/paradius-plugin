import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { detectProfile } from "../../dist/config/workspace/profiles.mjs";

describe("detectProfile", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-profile-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("defaults to core when no env and no marker", async () => {
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "core", source: "default" });
  });

  it("env PARADIUS_PROFILE=simpl trumps a core marker", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "core\n");
    const result = await detectProfile(workspace, { PARADIUS_PROFILE: "simpl" });
    assert.deepEqual(result, { profile: "simpl", source: "env" });
  });

  it("env PARADIUS_PROFILE=core trumps a simpl marker", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "simpl\n");
    const result = await detectProfile(workspace, { PARADIUS_PROFILE: "core" });
    assert.deepEqual(result, { profile: "core", source: "env" });
  });

  it("reads simpl from .paradius-profile marker", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "simpl\n");
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "simpl", source: "marker" });
  });

  it("reads core from .paradius-profile marker", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "core");
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "core", source: "marker" });
  });

  it("ignores invalid marker content and falls back to default", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "banana\n");
    const result = await detectProfile(workspace, {});
    assert.deepEqual(result, { profile: "core", source: "default" });
  });

  it("ignores invalid env value and falls back to marker then default", async () => {
    const result = await detectProfile(workspace, { PARADIUS_PROFILE: "nonsense" });
    assert.deepEqual(result, { profile: "core", source: "default" });
  });

  it("does NOT activate simpl just because pubspec.yaml exists", async () => {
    await writeFile(join(workspace, "pubspec.yaml"), "name: demo\n");
    const result = await detectProfile(workspace, {});
    assert.deepEqual(
      result,
      { profile: "core", source: "default" },
      "pubspec alone must never imply simpl — SIMPL scope is declared, not guessed",
    );
  });

  it("does NOT activate simpl from stray legacy files at cwd", async () => {
    await writeFile(join(workspace, "simpl_flutter_core"), "");
    await writeFile(join(workspace, "flo"), "");
    const result = await detectProfile(workspace, {});
    assert.equal(
      result.profile,
      "core",
      "no heuristic sniffing allowed — user must drop a .paradius-profile marker",
    );
  });
});
