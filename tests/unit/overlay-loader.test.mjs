import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { clearOverlayCache, loadOverlay } from "../../dist/config/overlay/loader.mjs";

/**
 * These tests exercise loadOverlay with three layers:
 *   user config (~/.paradius/config.json, redirected via PARADIUS_USER_CONFIG),
 *   workspace config (<cwd>/.cursor-session/paradius.config.json),
 *   env vars (PARADIUS_MODEL_*, PARADIUS_ROLE_*_MODEL).
 *
 * Each test isolates env so precedence can be asserted deterministically.
 */

const ENV_KEYS_TO_SNAPSHOT = [
  "PARADIUS_USER_CONFIG",
  "PARADIUS_MODEL_SONNET",
  "PARADIUS_MODEL_COMPOSER",
  "PARADIUS_MODEL_FALLBACK",
  "PARADIUS_MODEL_CUSTOM",
  "PARADIUS_ROLE_PLANNER_MODEL",
  "PARADIUS_ROLE_CODE_REVIEWER_MODEL",
];

function snapshotEnv() {
  const snap = new Map();
  for (const key of ENV_KEYS_TO_SNAPSHOT) {
    snap.set(key, process.env[key]);
  }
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

describe("overlay loader", () => {
  let workspace;
  let userCfgPath;
  let envSnapshot;

  beforeEach(async () => {
    envSnapshot = snapshotEnv();
    for (const key of ENV_KEYS_TO_SNAPSHOT) {
      Reflect.deleteProperty(process.env, key);
    }
    workspace = await mkdtemp(join(tmpdir(), "paradius-overlay-"));
    await mkdir(join(workspace, ".cursor-session"), { recursive: true });
    const userDir = await mkdtemp(join(tmpdir(), "paradius-overlay-user-"));
    userCfgPath = join(userDir, "config.json");
    process.env.PARADIUS_USER_CONFIG = userCfgPath;
    clearOverlayCache();
  });

  afterEach(async () => {
    clearOverlayCache();
    restoreEnv(envSnapshot);
    await rm(workspace, { recursive: true, force: true });
  });

  it("returns empty overlay when no config files and no env overrides exist", () => {
    const overlay = loadOverlay(workspace);
    assert.deepEqual(overlay, { models: {}, roles: {} });
  });

  it("reads workspace config when present", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "composer-2" } }),
    );
    const overlay = loadOverlay(workspace);
    assert.equal(overlay.models.SONNET, "composer-2");
  });

  it("reads user config when present", async () => {
    await writeFile(userCfgPath, JSON.stringify({ models: { FALLBACK: "composer-2" } }));
    const overlay = loadOverlay(workspace);
    assert.equal(overlay.models.FALLBACK, "composer-2");
  });

  it("workspace config overrides user config for the same key", async () => {
    await writeFile(userCfgPath, JSON.stringify({ models: { SONNET: "user-slug" } }));
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "workspace-slug" } }),
    );
    const overlay = loadOverlay(workspace);
    assert.equal(overlay.models.SONNET, "workspace-slug");
  });

  it("env var overrides workspace config for the same key", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "workspace-slug" } }),
    );
    process.env.PARADIUS_MODEL_SONNET = "env-slug";
    clearOverlayCache();
    const overlay = loadOverlay(workspace);
    assert.equal(overlay.models.SONNET, "env-slug");
  });

  it("merges keys across layers (no key shared → both kept)", async () => {
    await writeFile(userCfgPath, JSON.stringify({ models: { FALLBACK: "composer-2" } }));
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "sonnet-override" } }),
    );
    process.env.PARADIUS_MODEL_CUSTOM = "my-custom-slug";
    clearOverlayCache();
    const overlay = loadOverlay(workspace);
    assert.equal(overlay.models.FALLBACK, "composer-2");
    assert.equal(overlay.models.SONNET, "sonnet-override");
    assert.equal(overlay.models.CUSTOM, "my-custom-slug");
  });

  it("maps PARADIUS_ROLE_<NAME>_MODEL env var to role overlay (underscore → hyphen)", () => {
    process.env.PARADIUS_ROLE_CODE_REVIEWER_MODEL = "COMPOSER";
    clearOverlayCache();
    const overlay = loadOverlay(workspace);
    assert.deepEqual(overlay.roles["code-reviewer"], { model: "COMPOSER" });
  });

  it("silently ignores malformed config JSON (no throw)", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      "{ not: valid json",
    );
    const overlay = loadOverlay(workspace);
    assert.deepEqual(overlay, { models: {}, roles: {} });
  });

  it("silently ignores config whose shape fails schema validation", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: "not-an-object" }),
    );
    const overlay = loadOverlay(workspace);
    assert.deepEqual(overlay, { models: {}, roles: {} });
  });

  // Caching was removed on purpose. esbuild emits `loader.ts` and `models.ts`
  // as separate bundles, so a per-module cache would split and go stale when
  // env vars change mid-process. Two small JSON reads per dispatch are
  // negligible compared to the `cursor-agent` subprocess cost, so `loadOverlay`
  // is now pure. This test documents and enforces the new contract.
  it("reads disk on every call (no caching)", async () => {
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "initial" } }),
    );
    const first = loadOverlay(workspace);
    assert.equal(first.models.SONNET, "initial");
    await writeFile(
      join(workspace, ".cursor-session", "paradius.config.json"),
      JSON.stringify({ models: { SONNET: "updated" } }),
    );
    const second = loadOverlay(workspace);
    assert.equal(second.models.SONNET, "updated");
  });

  it("clearOverlayCache is a no-op kept for API compatibility", () => {
    // Just asserts it does not throw.
    clearOverlayCache();
    clearOverlayCache();
  });
});
