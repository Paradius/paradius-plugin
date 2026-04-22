import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clearOverlayCache } from "../../dist/config/overlay/loader.mjs";
import {
  CLI_MODEL_IDS,
  resolveModelId,
  resolveRoleModelId,
} from "../../dist/config/workspace/models.mjs";

/**
 * Integration tests: resolveModelId + resolveRoleModelId against the overlay.
 *
 * Precedence stack (most-specific wins):
 *   modelOverride arg > env PARADIUS_ROLE_<NAME>_MODEL > workspace roles.<name>.model
 *     > env PARADIUS_MODEL_<ALIAS> > workspace models.<ALIAS> > CLI_MODEL_IDS[alias]
 *
 * Every test isolates env and clears the overlay cache so precedence claims
 * are deterministic.
 */

const ENV_KEYS = [
  "PARADIUS_USER_CONFIG",
  "PARADIUS_MODEL_SONNET",
  "PARADIUS_MODEL_FALLBACK",
  "PARADIUS_ROLE_PLANNER_MODEL",
];

function snapshotEnv() {
  const snap = new Map();
  for (const key of ENV_KEYS) snap.set(key, process.env[key]);
  return snap;
}

function restoreEnv(snap) {
  for (const [key, value] of snap) {
    if (value === undefined) {
      Reflect.deleteProperty(process.env, key);
    } else {
      process.env[key] = value;
    }
  }
}

describe("resolveModelId with overlay", () => {
  let workspace;
  let envSnapshot;

  beforeEach(async () => {
    envSnapshot = snapshotEnv();
    for (const key of ENV_KEYS) Reflect.deleteProperty(process.env, key);
    workspace = await mkdtemp(join(tmpdir(), "paradius-resolve-"));
    await mkdir(join(workspace, ".cursor-session"), { recursive: true });
    const userDir = await mkdtemp(join(tmpdir(), "paradius-resolve-user-"));
    process.env.PARADIUS_USER_CONFIG = join(userDir, "config.json");
    clearOverlayCache();
  });

  afterEach(async () => {
    clearOverlayCache();
    restoreEnv(envSnapshot);
    await rm(workspace, { recursive: true, force: true });
  });

  it("falls back to CLI_MODEL_IDS without an overlay", () => {
    assert.equal(resolveModelId("SONNET"), CLI_MODEL_IDS.SONNET);
    assert.equal(resolveModelId("COMPOSER"), CLI_MODEL_IDS.COMPOSER);
    assert.equal(resolveModelId("FALLBACK"), CLI_MODEL_IDS.FALLBACK);
  });

  it("workspace config overrides the slug for a known alias", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "composer-2" } }),
    );
    assert.equal(resolveModelId("SONNET", workspace), "composer-2");
  });

  it("env var overrides workspace config for the same alias", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "workspace-slug" } }),
    );
    process.env.PARADIUS_MODEL_SONNET = "env-slug";
    clearOverlayCache();
    assert.equal(resolveModelId("SONNET", workspace), "env-slug");
  });
});

describe("resolveRoleModelId with overlay", () => {
  let workspace;
  let envSnapshot;

  beforeEach(async () => {
    envSnapshot = snapshotEnv();
    for (const key of ENV_KEYS) Reflect.deleteProperty(process.env, key);
    workspace = await mkdtemp(join(tmpdir(), "paradius-resolve-role-"));
    await mkdir(join(workspace, ".cursor-session"), { recursive: true });
    const userDir = await mkdtemp(join(tmpdir(), "paradius-resolve-role-user-"));
    process.env.PARADIUS_USER_CONFIG = join(userDir, "config.json");
    clearOverlayCache();
  });

  afterEach(async () => {
    clearOverlayCache();
    restoreEnv(envSnapshot);
    await rm(workspace, { recursive: true, force: true });
  });

  it("falls through to role alias when no override or overlay", () => {
    assert.equal(
      resolveRoleModelId("planner", "SONNET", { workspaceCwd: workspace }),
      CLI_MODEL_IDS.SONNET,
    );
  });

  it("modelOverride arg wins over role alias and overlay", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ roles: { planner: { model: "SONNET_LIGHT" } } }),
    );
    const result = resolveRoleModelId("planner", "SONNET", {
      workspaceCwd: workspace,
      modelOverride: "FALLBACK",
    });
    assert.equal(result, CLI_MODEL_IDS.FALLBACK);
  });

  it("modelOverride accepts a literal slug as escape hatch", () => {
    const result = resolveRoleModelId("planner", "SONNET", {
      workspaceCwd: workspace,
      modelOverride: "my-custom-slug-12345",
    });
    assert.equal(result, "my-custom-slug-12345");
  });

  it("workspace roles.<name>.model overrides the role's default alias", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ roles: { planner: { model: "COMPOSER" } } }),
    );
    assert.equal(
      resolveRoleModelId("planner", "SONNET", { workspaceCwd: workspace }),
      CLI_MODEL_IDS.COMPOSER,
    );
  });

  it("env PARADIUS_ROLE_<NAME>_MODEL overrides workspace role config", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ roles: { planner: { model: "SONNET_LIGHT" } } }),
    );
    process.env.PARADIUS_ROLE_PLANNER_MODEL = "COMPOSER";
    clearOverlayCache();
    assert.equal(
      resolveRoleModelId("planner", "SONNET", { workspaceCwd: workspace }),
      CLI_MODEL_IDS.COMPOSER,
    );
  });

  it("overlay models.<ALIAS> rebinding composes with role-level alias selection", async () => {
    // planner uses alias SONNET by default; user remaps SONNET -> composer-2.
    // resolveRoleModelId should return the remapped slug.
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "composer-2" } }),
    );
    assert.equal(
      resolveRoleModelId("planner", "SONNET", { workspaceCwd: workspace }),
      "composer-2",
    );
  });
});
