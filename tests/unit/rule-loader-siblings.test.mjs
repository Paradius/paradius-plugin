import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CAPABILITY_SIBLINGS, loadRules } from "../../dist/lib/rule-loader.mjs";

describe("CAPABILITY_SIBLINGS registry", () => {
  it("maps simpl-spring to kotlin-simpl", () => {
    assert.deepEqual(CAPABILITY_SIBLINGS["simpl-spring"], ["kotlin-simpl"]);
  });

  it("is frozen", () => {
    assert.ok(Object.isFrozen(CAPABILITY_SIBLINGS));
  });
});

describe("loadRules sibling co-load", () => {
  let root;
  let assetsRulesDir;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-rules-siblings-"));
    assetsRulesDir = join(root, "rules");
    for (const dir of ["core", "kotlin", "spring", "simpl-spring", "kotlin-simpl"]) {
      await mkdir(join(assetsRulesDir, dir), { recursive: true });
    }
    await writeFile(join(assetsRulesDir, "core", "a.mdc"), "CORE", "utf8");
    await writeFile(join(assetsRulesDir, "kotlin", "a.mdc"), "KOTLIN", "utf8");
    await writeFile(join(assetsRulesDir, "spring", "a.mdc"), "SPRING", "utf8");
    await writeFile(join(assetsRulesDir, "simpl-spring", "a.mdc"), "SIMPL_SPRING", "utf8");
    await writeFile(join(assetsRulesDir, "kotlin-simpl", "a.mdc"), "KOTLIN_SIMPL", "utf8");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("co-loads kotlin-simpl when simpl-spring capability is active", async () => {
    const text = await loadRules({
      tokens: ["core", "kotlin", "spring", "simpl-spring?"],
      assetsDir: assetsRulesDir,
      profile: "simpl",
      capabilities: {
        flutter: false,
        kotlin: true,
        spring: true,
        "simpl-spring": true,
      },
      tier: "executor",
    });
    assert.ok(text.includes("CORE"));
    assert.ok(text.includes("KOTLIN"));
    assert.ok(text.includes("SPRING"));
    assert.ok(text.includes("SIMPL_SPRING"));
    assert.ok(text.includes("KOTLIN_SIMPL"), "kotlin-simpl sibling should be auto-loaded");
  });

  it("does NOT load kotlin-simpl when simpl-spring is inactive", async () => {
    const text = await loadRules({
      tokens: ["core", "kotlin", "spring", "simpl-spring?"],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: {
        flutter: false,
        kotlin: true,
        spring: true,
        "simpl-spring": false,
      },
      tier: "executor",
    });
    assert.ok(text.includes("KOTLIN"));
    assert.ok(text.includes("SPRING"));
    assert.ok(!text.includes("SIMPL_SPRING"));
    assert.ok(!text.includes("KOTLIN_SIMPL"));
  });

  it("canonical kotlin works without simpl-spring", async () => {
    const text = await loadRules({
      tokens: ["core", "kotlin"],
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: {
        flutter: false,
        kotlin: true,
        spring: false,
        "simpl-spring": false,
      },
      tier: "executor",
    });
    assert.ok(text.includes("KOTLIN"));
    assert.ok(!text.includes("KOTLIN_SIMPL"));
  });
});
