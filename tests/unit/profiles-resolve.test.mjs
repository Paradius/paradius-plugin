import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resolveProfile } from "../../dist/config/workspace/profiles.mjs";

describe("resolveProfile — input override", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-resolve-profile-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("uses explicit input.profile over env and marker", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "core\n");
    const result = await resolveProfile({ profile: "simpl" }, workspace, {
      PARADIUS_PROFILE: "core",
    });
    assert.deepEqual(result, { profile: "simpl", source: "input" });
  });

  it("uses explicit input.profile=core even when env/marker say simpl", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "simpl\n");
    const result = await resolveProfile({ profile: "core" }, workspace, {
      PARADIUS_PROFILE: "simpl",
    });
    assert.deepEqual(result, { profile: "core", source: "input" });
  });

  it("falls back to env detection when input.profile is undefined", async () => {
    const result = await resolveProfile({}, workspace, { PARADIUS_PROFILE: "simpl" });
    assert.deepEqual(result, { profile: "simpl", source: "env" });
  });

  it("PARADIUS_ACTIVE_PROFILE wins over PARADIUS_PROFILE when input.profile is undefined", async () => {
    const result = await resolveProfile({}, workspace, {
      PARADIUS_ACTIVE_PROFILE: "simpl",
      PARADIUS_PROFILE: "core",
    });
    assert.deepEqual(result, { profile: "simpl", source: "active_profile" });
  });

  it("falls back to marker detection when input.profile is undefined and no env", async () => {
    await writeFile(join(workspace, ".paradius-profile"), "simpl\n");
    const result = await resolveProfile({}, workspace, {});
    assert.deepEqual(result, { profile: "simpl", source: "marker" });
  });

  it("falls back to default core when nothing is set", async () => {
    const result = await resolveProfile({}, workspace, {});
    assert.deepEqual(result, { profile: "core", source: "default" });
  });

  it("ignores non-profile keys on the input shape", async () => {
    const result = await resolveProfile(
      { profile: "simpl", task: "anything", role: "planner" },
      workspace,
      {},
    );
    assert.equal(result.profile, "simpl");
    assert.equal(result.source, "input");
  });
});
