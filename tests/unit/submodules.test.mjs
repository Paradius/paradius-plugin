import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  detectSubmodules,
  renderSubmodulesBlock,
} from "../../dist/config/workspace/submodules.mjs";

async function writeModule(root, relDir, files) {
  const modulePath = join(root, relDir);
  await mkdir(modulePath, { recursive: true });
  for (const [name, contents] of Object.entries(files)) {
    await writeFile(join(modulePath, name), contents, "utf8");
  }
  return modulePath;
}

describe("detectSubmodules", () => {
  let root;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-submods-"));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("finds a Flutter submodule via pubspec.yaml", async () => {
    const flo = await writeModule(root, "flo", {
      "pubspec.yaml": "name: flo\n",
    });
    const result = await detectSubmodules(root);
    assert.equal(result.length, 1);
    assert.deepEqual(
      { name: result[0].name, path: result[0].path, type: result[0].type },
      { name: "flo", path: flo, type: "flutter" },
    );
    assert.equal(result[0].relPath, "flo");
  });

  it("classifies a Kotlin+Spring submodule via build.gradle.kts markers", async () => {
    await writeModule(root, "rest-gateway-comms", {
      "build.gradle.kts": `
        plugins {
          kotlin("jvm")
          kotlin("plugin.spring")
        }
      `,
    });
    const result = await detectSubmodules(root);
    assert.equal(result.length, 1);
    assert.equal(result[0].type, "kotlin-spring");
    assert.equal(result[0].name, "rest-gateway-comms");
  });

  it("classifies a Kotlin-only module without Spring markers", async () => {
    await writeModule(root, "simpl-core-models", {
      "build.gradle.kts": `plugins { kotlin("jvm") }`,
    });
    const [m] = await detectSubmodules(root);
    assert.equal(m.type, "kotlin");
  });

  it("falls back to 'gradle' for build.gradle.kts without kotlin/spring markers", async () => {
    await writeModule(root, "some-module", {
      "build.gradle.kts": "plugins { java }",
    });
    const [m] = await detectSubmodules(root);
    assert.equal(m.type, "gradle");
  });

  it("excludes the workspace root itself when it owns a manifest", async () => {
    await writeFile(join(root, "pubspec.yaml"), "name: root\n", "utf8");
    await writeModule(root, "inner", { "pubspec.yaml": "name: inner\n" });
    const result = await detectSubmodules(root);
    assert.equal(result.length, 1);
    assert.equal(result[0].name, "inner");
  });

  it("skips ignored directories like node_modules, .git, build", async () => {
    await writeModule(root, "node_modules/pkg", {
      "pubspec.yaml": "name: leaked\n",
    });
    await writeModule(root, ".git/hooks", { "pubspec.yaml": "name: leaked\n" });
    await writeModule(root, "build/flutter", { "pubspec.yaml": "name: leaked\n" });
    const result = await detectSubmodules(root);
    assert.deepEqual(result, []);
  });

  it("returns results sorted by type then path for stable output", async () => {
    await writeModule(root, "zeta", { "pubspec.yaml": "name: zeta\n" });
    await writeModule(root, "alpha", { "pubspec.yaml": "name: alpha\n" });
    await writeModule(root, "kmod", {
      "build.gradle.kts": `plugins { kotlin("jvm") }`,
    });
    const result = await detectSubmodules(root);
    assert.deepEqual(
      result.map((s) => `${s.type}:${s.name}`),
      ["flutter:alpha", "flutter:zeta", "kotlin:kmod"],
    );
  });

  it("returns empty array when no submodules are present", async () => {
    const result = await detectSubmodules(root);
    assert.deepEqual(result, []);
  });

  it("filters out submodules nested under another detected submodule", async () => {
    await writeModule(root, "flo", { "pubspec.yaml": "name: flo\n" });
    await writeModule(root, "flo/android", {
      "build.gradle.kts": `plugins { kotlin("jvm") }`,
    });
    await writeModule(root, "flo/android/app", {
      "build.gradle.kts": `plugins { kotlin("jvm") }`,
    });
    const result = await detectSubmodules(root);
    assert.equal(result.length, 1);
    assert.equal(result[0].name, "flo");
  });

  it("does not treat sibling modules with shared prefixes as nested", async () => {
    await writeModule(root, "flo", { "pubspec.yaml": "name: flo\n" });
    await writeModule(root, "flo-dev", { "pubspec.yaml": "name: flo-dev\n" });
    const result = await detectSubmodules(root);
    assert.deepEqual(result.map((s) => s.name).sort(), ["flo", "flo-dev"]);
  });
});

describe("renderSubmodulesBlock", () => {
  it("returns empty string for empty input so mono-stack workspaces stay clean", () => {
    assert.equal(renderSubmodulesBlock([]), "");
  });

  it("groups by type and emits absolute paths", () => {
    const out = renderSubmodulesBlock([
      { name: "flo", path: "/ws/flo", relPath: "flo", type: "flutter" },
      { name: "api", path: "/ws/api", relPath: "api", type: "kotlin-spring" },
      { name: "app", path: "/ws/app", relPath: "app", type: "flutter" },
    ]);
    assert.match(out, /\[PARADIUS_SUBPROJECTS\]/);
    assert.match(out, /flutter:\n {2}flo — \/ws\/flo\n {2}app — \/ws\/app/);
    assert.match(out, /kotlin-spring:\n {2}api — \/ws\/api/);
    assert.match(out, /Pass subproject_cwd=<absolute path>/);
    assert.match(out, /\[\/PARADIUS_SUBPROJECTS\]/);
  });
});
