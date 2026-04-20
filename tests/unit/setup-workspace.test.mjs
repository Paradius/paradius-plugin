import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = fileURLToPath(new URL("../..", import.meta.url));
const setupScript = join(pluginRoot, "scripts", "setup-workspace.mjs");

/**
 * @param {string} workspaceDir
 * @returns {Promise<void>}
 */
function runSetup(workspaceDir) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [setupScript, "--workspace", workspaceDir], {
      cwd: pluginRoot,
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    child.stderr?.on("data", (c) => {
      stderr += String(c);
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`setup-workspace exited ${code}: ${stderr}`));
    });
  });
}

/**
 * @param {string} dir
 * @param {Record<string, string>} files — relative path -> content
 */
async function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const p = join(dir, rel);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, content, "utf8");
  }
}

describe("setup-workspace.mjs (subprocess)", { concurrency: false }, () => {
  /** @type {string} */
  let workspace;

  beforeEach(async () => {
    workspace = await mkdtemp(join(tmpdir(), "paradius-setup-ws-"));
  });

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  const cases = [
    {
      name: "Gradle + Simpl marker → simpl + ./gradlew test",
      files: {
        "settings.gradle.kts": 'rootProject.name = "demo"\n',
        "build.gradle.kts": "plugins { }\n",
        "module/build.gradle.kts": 'group = "com.simplautomation"\n',
      },
      wantProfile: "simpl",
      wantCommand: "./gradlew test",
    },
    {
      name: "Gradle without Simpl marker → core + ./gradlew test",
      files: {
        "settings.gradle.kts": 'rootProject.name = "demo"\n',
        "build.gradle.kts": "plugins { }\n",
      },
      wantProfile: "core",
      wantCommand: "./gradlew test",
    },
    {
      name: "Flutter pubspec → core + flutter test",
      files: {
        "pubspec.yaml": "name: demo\nflutter:\n  sdk: flutter\n",
      },
      wantProfile: "core",
      wantCommand: "flutter test",
    },
    {
      name: "Dart-only pubspec → core + dart test",
      files: {
        "pubspec.yaml": "name: demo\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n",
      },
      wantProfile: "core",
      wantCommand: "dart test",
    },
    {
      name: "package.json with scripts.test → core + pnpm test",
      files: {
        "package.json": JSON.stringify({ name: "x", scripts: { test: "vitest" } }),
      },
      wantProfile: "core",
      wantCommand: "pnpm test",
    },
    {
      name: "empty workspace → core + pnpm test",
      files: {},
      wantProfile: "core",
      wantCommand: "pnpm test",
    },
  ];

  for (const c of cases) {
    it(c.name, async () => {
      await writeTree(workspace, c.files);
      await runSetup(workspace);
      const profile = (await readFile(join(workspace, ".paradius-profile"), "utf8")).trim();
      const pre = JSON.parse(
        await readFile(join(workspace, ".paradius-precompletion.json"), "utf8"),
      );
      assert.equal(profile, c.wantProfile);
      assert.equal(pre.command, c.wantCommand);
      assert.equal(pre.timeout_ms, 1_800_000);
      assert.equal(pre.required, true);
    });
  }

  it("idempotency: second run does not overwrite marker files", async () => {
    await writeTree(workspace, {
      "settings.gradle.kts": 'rootProject.name = "demo"\n',
      "build.gradle.kts": "plugins { }\n",
    });
    await runSetup(workspace);
    const profile1 = await readFile(join(workspace, ".paradius-profile"), "utf8");
    const pre1 = await readFile(join(workspace, ".paradius-precompletion.json"), "utf8");
    await runSetup(workspace);
    const profile2 = await readFile(join(workspace, ".paradius-profile"), "utf8");
    const pre2 = await readFile(join(workspace, ".paradius-precompletion.json"), "utf8");
    assert.equal(profile1, profile2);
    assert.equal(pre1, pre2);
  });

  it(".gitignore: absent → created with entry", async () => {
    await runSetup(workspace);
    const gi = await readFile(join(workspace, ".gitignore"), "utf8");
    assert.ok(gi.includes(".cursor/docs/paradius/"));
  });

  it(".gitignore: existing without entry → newline then entry", async () => {
    await writeFile(join(workspace, ".gitignore"), "node_modules", "utf8");
    await runSetup(workspace);
    const gi = await readFile(join(workspace, ".gitignore"), "utf8");
    assert.ok(gi.startsWith("node_modules\n"));
    assert.ok(gi.includes(".cursor/docs/paradius/\n"));
  });

  it(".gitignore: entry already present → unchanged", async () => {
    const original = "node_modules\n.cursor/docs/paradius/\n";
    await writeFile(join(workspace, ".gitignore"), original, "utf8");
    await runSetup(workspace);
    const gi = await readFile(join(workspace, ".gitignore"), "utf8");
    assert.equal(gi, original);
  });
});
