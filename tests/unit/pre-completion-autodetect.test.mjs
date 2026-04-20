import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  effectivePreCompletionCommand,
  readPreCompletionConfig,
} from "../../dist/lib/pre-completion-config.mjs";

describe("pre-completion auto-detect", () => {
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-pc-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("empty tmpdir → pnpm test (auto)", async () => {
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "pnpm test", source: "auto" });
    const cfg = await readPreCompletionConfig(workspace);
    assert.equal(cfg.command, "pnpm test");
  });

  it("pubspec with flutter block → flutter test", async () => {
    await writeFile(join(workspace, "pubspec.yaml"), "name: x\nflutter:\n  sdk: flutter\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "flutter test", source: "auto" });
  });

  it("pubspec without flutter block → dart test", async () => {
    await writeFile(join(workspace, "pubspec.yaml"), "name: x\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "dart test", source: "auto" });
  });

  it("build.gradle.kts → ./gradlew test", async () => {
    await writeFile(join(workspace, "build.gradle.kts"), "plugins {}\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "./gradlew test", source: "auto" });
  });

  it("build.gradle → ./gradlew test", async () => {
    await writeFile(join(workspace, "build.gradle"), "// groovy\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "./gradlew test", source: "auto" });
  });

  it("Cargo.toml → cargo test", async () => {
    await writeFile(join(workspace, "Cargo.toml"), "[package]\nname = 'x'\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "cargo test", source: "auto" });
  });

  it("go.mod → go test ./...", async () => {
    await writeFile(join(workspace, "go.mod"), "module example.com/x\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "go test ./...", source: "auto" });
  });

  it("explicit .paradius-precompletion.json wins over pubspec", async () => {
    await writeFile(join(workspace, "pubspec.yaml"), "name: x\nflutter:\n");
    await writeFile(
      join(workspace, ".paradius-precompletion.json"),
      JSON.stringify({ command: "make verify" }),
    );
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "make verify", source: "file" });
    const cfg = await readPreCompletionConfig(workspace);
    assert.equal(cfg.command, "make verify");
  });

  it("flutter pubspec wins over build.gradle.kts when both exist", async () => {
    await writeFile(join(workspace, "pubspec.yaml"), "name: x\nflutter:\n");
    await writeFile(join(workspace, "build.gradle.kts"), "plugins {}\n");
    const e = await effectivePreCompletionCommand(workspace);
    assert.deepEqual(e, { command: "flutter test", source: "auto" });
  });
});
