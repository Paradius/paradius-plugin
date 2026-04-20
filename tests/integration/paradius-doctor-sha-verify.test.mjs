import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const doctor = resolve(pluginRoot, "scripts/paradius-doctor.mjs");

async function mkInstallDir(sha) {
  const dir = join(tmpdir(), `pdx-doc-${Date.now()}-${Math.random()}`);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, ".paradius-install-state.json"),
    JSON.stringify({
      version: 1,
      installed_sha: sha,
      previous_sha: null,
      installed_at: new Date().toISOString(),
      source_path: pluginRoot,
      tool_version: "2.0.0",
    }),
  );
  return dir;
}

test("doctor exits 0 when installed_sha matches HEAD of source", async () => {
  const { stdout } = spawnSync("git", ["-C", pluginRoot, "rev-parse", "HEAD"], {
    encoding: "utf8",
  });
  const sha = stdout.trim();
  const dir = await mkInstallDir(sha);
  const r = spawnSync("node", [doctor], {
    env: { ...process.env, PARADIUS_INSTALL_DIR: dir, PARADIUS_DEV_REPO: pluginRoot },
  });
  assert.equal(r.status, 0, r.stderr.toString());
  await rm(dir, { recursive: true, force: true });
});

test("doctor exits 1 when installed_sha differs from HEAD", async () => {
  const dir = await mkInstallDir("0".repeat(40));
  const r = spawnSync("node", [doctor], {
    env: { ...process.env, PARADIUS_INSTALL_DIR: dir, PARADIUS_DEV_REPO: pluginRoot },
  });
  assert.equal(r.status, 1);
  const combined = r.stdout.toString() + r.stderr.toString();
  assert.match(combined, /installed_sha.*does not match/i);
  assert.match(combined, /rollback|reinstall|resync/i);
  await rm(dir, { recursive: true, force: true });
});

test("doctor warns (exit 0) if install-state is absent", async () => {
  const dir = join(tmpdir(), `pdx-doc3-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  const r = spawnSync("node", [doctor], {
    env: { ...process.env, PARADIUS_INSTALL_DIR: dir, PARADIUS_DEV_REPO: pluginRoot },
  });
  assert.equal(r.status, 0);
  assert.match(r.stdout.toString(), /install-state.*absent/i);
  await rm(dir, { recursive: true, force: true });
});
