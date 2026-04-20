import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { CAPABILITIES, detectCapabilities } from "../../dist/config/workspace/capabilities.mjs";

async function aggregatorRoot(dir) {
  await writeFile(join(dir, "settings.gradle.kts"), 'rootProject.name = "demo"\n');
  await writeFile(join(dir, "build.gradle.kts"), "plugins { }\n");
}

async function writeModuleBuild(dir, name, contents) {
  const modDir = join(dir, name);
  await mkdir(modDir, { recursive: true });
  await writeFile(join(modDir, "build.gradle.kts"), contents);
}

describe("kotlin capability", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-ks-kotlin-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("kotlin=false when no Gradle aggregator", async () => {
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.kotlin, false);
  });

  it('kotlin=false when aggregator but no kotlin("jvm") module', async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(workspace, "pure-java", 'plugins { id("java-library") }\n');
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.kotlin, false);
  });

  it('kotlin=true when a module declares kotlin("jvm")', async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(workspace, "lib", 'plugins { kotlin("jvm") version "2.1.20" }\n');
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.kotlin, true);
  });

  it("kotlin registry entry exists", () => {
    assert.ok("kotlin" in CAPABILITIES);
  });
});

describe("spring capability", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-ks-spring-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("spring=false when no aggregator", async () => {
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.spring, false);
  });

  it('spring=true when app declares id("org.springframework.boot")', async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(
      workspace,
      "app",
      'plugins { kotlin("jvm") version "2.1.20"; id("org.springframework.boot") version "3.4.2" }\n',
    );
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.spring, true);
  });

  it('spring=true when library declares kotlin("plugin.spring")', async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(
      workspace,
      "lib",
      'plugins { kotlin("jvm"); kotlin("plugin.spring") }\n',
    );
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.spring, true);
  });

  it("spring=true when module imports spring-boot-dependencies BOM", async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(
      workspace,
      "bom-consumer",
      'dependencies { implementation(platform("org.springframework.boot:spring-boot-dependencies:3.4.2")) }\n',
    );
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.spring, true);
  });

  it("spring=false when only kotlin plugin is present", async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(workspace, "pure", 'plugins { kotlin("jvm") }\n');
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.spring, false);
  });
});

describe("simpl-spring capability (compound)", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-ks-simplspring-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("false when kotlin+spring but no SIMPL marker", async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(
      workspace,
      "app",
      'plugins { kotlin("jvm"); id("org.springframework.boot") version "3.4.2" }\ngroup = "com.example"\n',
    );
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.kotlin, true);
    assert.equal(flags.spring, true);
    assert.equal(flags["simpl-spring"], false);
  });

  it('true via group = "com.simplautomation"', async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(
      workspace,
      "lib",
      'plugins { kotlin("jvm"); kotlin("plugin.spring") }\ngroup = "com.simplautomation"\nversion = "1.0.0"\n',
    );
    const flags = await detectCapabilities(workspace);
    assert.equal(flags["simpl-spring"], true);
  });

  it("true via GAV substring com.simplautomation:simpl-", async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(
      workspace,
      "consumer",
      [
        'plugins { kotlin("jvm"); id("org.springframework.boot") version "3.4.2" }',
        "dependencies {",
        '  implementation("com.simplautomation:simpl-spring-kafka:1.0.0")',
        "}",
        "",
      ].join("\n"),
    );
    const flags = await detectCapabilities(workspace);
    assert.equal(flags["simpl-spring"], true);
  });

  it("false when neither kotlin nor spring detected even with SIMPL marker", async () => {
    await aggregatorRoot(workspace);
    await writeModuleBuild(workspace, "weird", 'group = "com.simplautomation"\n');
    const flags = await detectCapabilities(workspace);
    assert.equal(flags.kotlin, false);
    assert.equal(flags.spring, false);
    assert.equal(flags["simpl-spring"], false);
  });
});

describe("isSimplSpringWorkspace helper", () => {
  it("matches the simpl-spring capability flag", async () => {
    const { isSimplSpringWorkspace } = await import("../../dist/config/workspace/capabilities.mjs");
    const workspace = await mkdtemp(join(tmpdir(), "paradius-ks-helper-"));
    try {
      await aggregatorRoot(workspace);
      await writeModuleBuild(
        workspace,
        "lib",
        'plugins { kotlin("jvm"); kotlin("plugin.spring") }\ngroup = "com.simplautomation"\n',
      );
      assert.equal(await isSimplSpringWorkspace(workspace), true);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
