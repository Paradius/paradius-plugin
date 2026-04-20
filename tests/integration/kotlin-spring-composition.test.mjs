import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { detectCapabilities } from "../../dist/config/workspace/capabilities.mjs";
import { loadRules } from "../../dist/lib/rule-loader.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ASSETS_RULES = resolve(__dirname, "../../assets/rules");

async function simplSpringWorkspace(root) {
  await writeFile(join(root, "settings.gradle.kts"), 'rootProject.name = "demo"\n');
  await writeFile(join(root, "build.gradle.kts"), "plugins {}\n");
  const mod = join(root, "some-lib");
  await mkdir(mod, { recursive: true });
  await writeFile(
    join(mod, "build.gradle.kts"),
    [
      'plugins { kotlin("jvm") version "2.1.20"; kotlin("plugin.spring") }',
      'group = "com.simplautomation"',
      'dependencies { implementation("com.simplautomation:simpl-spring-kafka:1.0.0") }',
      "",
    ].join("\n"),
  );
}

describe("kotlin-spring composition (integration)", () => {
  let ws;

  beforeEach(async () => {
    ws = await mkdtemp(join(tmpdir(), "paradius-ks-int-"));
  });

  afterEach(async () => {
    await rm(ws, { recursive: true, force: true });
  });

  it("kotlin-spring-app-builder rules materialize all 4 folders", async () => {
    await simplSpringWorkspace(ws);
    const caps = await detectCapabilities(ws);
    assert.equal(caps.kotlin, true);
    assert.equal(caps.spring, true);
    assert.equal(caps["simpl-spring"], true);

    const text = await loadRules({
      tokens: ["core", "kotlin", "spring", "simpl-spring?"],
      assetsDir: ASSETS_RULES,
      profile: "simpl",
      capabilities: caps,
      tier: "executor",
      role: "kotlin-spring-app-builder",
    });

    assert.ok(text.length > 0, "rule text must not be empty");
    assert.ok(text.includes("# Kotlin best practices"), "kotlin/00 content must be present");
    assert.ok(text.includes("# Spring Boot baseline"), "spring/00 content must be present");
    assert.ok(
      text.includes("# SIMPL Kotlin+Spring architecture"),
      "simpl-spring/00 content must be present",
    );
    assert.ok(
      text.includes("# SIMPL Kotlin idioms (observed)"),
      "kotlin-simpl/00 content must be present (sibling co-load)",
    );
  });

  it("kotlin-only workspace does not pull simpl-spring content", async () => {
    await writeFile(join(ws, "settings.gradle.kts"), 'rootProject.name = "demo"\n');
    await writeFile(join(ws, "build.gradle.kts"), "plugins {}\n");
    const mod = join(ws, "pure-kotlin");
    await mkdir(mod, { recursive: true });
    await writeFile(join(mod, "build.gradle.kts"), 'plugins { kotlin("jvm") version "2.1.20" }\n');
    const caps = await detectCapabilities(ws);
    assert.equal(caps.kotlin, true);
    assert.equal(caps.spring, false);
    assert.equal(caps["simpl-spring"], false);

    const text = await loadRules({
      tokens: ["core", "kotlin", "spring?", "simpl-spring?"],
      assetsDir: ASSETS_RULES,
      profile: "core",
      capabilities: caps,
      tier: "executor",
      role: "kotlin-spring-test-writer",
    });

    assert.ok(text.includes("# Kotlin best practices"));
    assert.ok(!text.includes("# Spring Boot baseline"));
    assert.ok(!text.includes("# SIMPL Kotlin+Spring architecture"));
    assert.ok(!text.includes("# SIMPL Kotlin idioms (observed)"));
  });

  it("flutter + kotlin coexistence (multi-stack monorepo)", async () => {
    await writeFile(join(ws, "settings.gradle.kts"), 'rootProject.name = "demo"\n');
    await writeFile(join(ws, "build.gradle.kts"), "plugins {}\n");
    await writeFile(join(ws, "pubspec.yaml"), "name: some_flutter_app\n");
    const mod = join(ws, "pure-kotlin");
    await mkdir(mod, { recursive: true });
    await writeFile(join(mod, "build.gradle.kts"), 'plugins { kotlin("jvm") version "2.1.20" }\n');
    const caps = await detectCapabilities(ws);
    assert.equal(caps.flutter, true);
    assert.equal(caps.kotlin, true);
  });
});

describe("capability routing — forbidden combinations", () => {
  it("role requiring 'kotlin' throws when workspace lacks kotlin capability", async () => {
    const ws = await mkdtemp(join(tmpdir(), "paradius-ks-route-"));
    try {
      const caps = await detectCapabilities(ws);
      assert.equal(caps.kotlin, false);

      await assert.rejects(
        () =>
          loadRules({
            tokens: ["core", "kotlin"],
            assetsDir: ASSETS_RULES,
            profile: "core",
            capabilities: caps,
            tier: "executor",
          }),
        /workspace lacks it/,
      );
    } finally {
      await rm(ws, { recursive: true, force: true });
    }
  });

  it("role with 'kotlin?' degrades gracefully on non-kotlin workspace", async () => {
    const ws = await mkdtemp(join(tmpdir(), "paradius-ks-opt-"));
    try {
      const caps = await detectCapabilities(ws);
      const text = await loadRules({
        tokens: ["core", "kotlin?"],
        assetsDir: ASSETS_RULES,
        profile: "core",
        capabilities: caps,
        tier: "executor",
      });
      assert.ok(!text.includes("# Kotlin best practices"));
    } finally {
      await rm(ws, { recursive: true, force: true });
    }
  });
});
