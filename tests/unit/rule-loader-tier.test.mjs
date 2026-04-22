import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { loadRules } from "../../dist/lib/rule-loader.mjs";

async function writeMdc(dir, name, body) {
  await writeFile(join(dir, `${name}.mdc`), body, "utf8");
}

describe("loadRules tier matrix", () => {
  let root;
  let assetsRulesDir;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-tier-rules-"));
    assetsRulesDir = join(root, "rules");
    await mkdir(join(assetsRulesDir, "core"), { recursive: true });
    await mkdir(join(assetsRulesDir, "main"), { recursive: true });
    await mkdir(join(assetsRulesDir, "coordinator"), { recursive: true });
    await mkdir(join(assetsRulesDir, "executor"), { recursive: true });
    await mkdir(join(assetsRulesDir, "flutter"), { recursive: true });
    await mkdir(join(assetsRulesDir, "simpl"), { recursive: true });
    await writeMdc(join(assetsRulesDir, "core"), "00", "---\n---\nCORE");
    await writeMdc(join(assetsRulesDir, "main"), "00", "---\n---\nMAIN");
    await writeMdc(join(assetsRulesDir, "coordinator"), "00", "---\n---\nCOORD");
    await writeMdc(join(assetsRulesDir, "executor"), "00", "---\n---\nEXEC");
    await writeMdc(join(assetsRulesDir, "flutter"), "00", "---\n---\nFLUTTER");
    await writeMdc(join(assetsRulesDir, "simpl"), "00", "---\n---\nSIMPL");
    const internalsDir = join(root, "assets", "docs", "internals");
    await mkdir(internalsDir, { recursive: true });
    await writeFile(join(internalsDir, "rules-injection.md"), "# INTERNALS\n", "utf8");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("tier=main includes core+main and excludes coordinator, executor, flutter, simpl", async () => {
    const text = await loadRules({
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: true },
      tier: "main",
      tokens: [],
    });
    assert.match(text, /CORE/);
    assert.match(text, /MAIN/);
    assert.equal(text.includes("COORD"), false);
    assert.equal(text.includes("EXEC"), false);
    assert.equal(text.includes("FLUTTER"), false);
    assert.equal(text.includes("SIMPL"), false);
  });

  it("tier=coordinator profile=simpl + flutter loads core+coord+flutter+simpl (no executor)", async () => {
    const text = await loadRules({
      assetsDir: assetsRulesDir,
      profile: "simpl",
      capabilities: { flutter: true },
      tier: "coordinator",
      tokens: ["core", "flutter?", "simpl?"],
    });
    assert.match(text, /CORE/);
    assert.match(text, /COORD/);
    assert.match(text, /FLUTTER/);
    assert.match(text, /SIMPL/);
    assert.equal(text.includes("MAIN"), false);
    assert.equal(text.includes("EXEC"), false);
  });

  it("tier=executor profile=core + flutter loads core+executor+flutter (no main/coord/simpl)", async () => {
    const text = await loadRules({
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: true },
      tier: "executor",
      tokens: ["core", "flutter?"],
    });
    assert.match(text, /CORE/);
    assert.match(text, /EXEC/);
    assert.match(text, /FLUTTER/);
    assert.equal(text.includes("MAIN"), false);
    assert.equal(text.includes("COORD"), false);
    assert.equal(text.includes("SIMPL"), false);
  });

  it("role=plugin-updater appends docs/internals markdown (no strip)", async () => {
    const text = await loadRules({
      assetsDir: assetsRulesDir,
      profile: "core",
      capabilities: { flutter: false },
      tier: "coordinator",
      tokens: ["core"],
      role: "plugin-updater",
    });
    assert.match(text, /CORE/);
    assert.match(text, /INTERNALS/);
  });
});
