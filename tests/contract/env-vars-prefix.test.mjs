import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { detectProfile } from "../../dist/config/workspace/profiles.mjs";

describe("PARADIUS_ACTIVE_PROFILE detection", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-env-contract-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("reads PARADIUS_ACTIVE_PROFILE with first priority over PARADIUS_PROFILE", async () => {
    const det = await detectProfile(workspace, {
      PARADIUS_ACTIVE_PROFILE: "simpl",
      PARADIUS_PROFILE: "core",
    });
    assert.equal(det.profile, "simpl");
    assert.equal(det.source, "active_profile");
  });

  it("falls back to PARADIUS_PROFILE when PARADIUS_ACTIVE_PROFILE is unset", async () => {
    const det = await detectProfile(workspace, { PARADIUS_PROFILE: "simpl" });
    assert.equal(det.profile, "simpl");
    assert.equal(det.source, "env");
  });

  it("does not read unprefixed ACTIVE_PROFILE; PARADIUS_ACTIVE_PROFILE is the only active-profile source", async () => {
    const det = await detectProfile(workspace, {
      ACTIVE_PROFILE: "simpl",
      PARADIUS_PROFILE: "core",
    });
    assert.equal(det.profile, "core");
    assert.equal(det.source, "env");
  });
});
