import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("paradius-install writes .paradius-install-state.json with installed_sha", async () => {
  const dest = join(tmpdir(), `pdx-inst-${Date.now()}`);
  await mkdir(dest, { recursive: true });
  const r = spawnSync(
    "node",
    [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest],
    { cwd: pluginRoot, env: { ...process.env, PARADIUS_INSTALL_DIR: dest } },
  );
  assert.equal(r.status, 0, r.stderr.toString());
  const body = await readFile(join(dest, ".paradius-install-state.json"), "utf8");
  const parsed = JSON.parse(body);
  assert.equal(parsed.version, 1);
  assert.match(parsed.installed_sha, /^[a-f0-9]{40}$/);
  assert.ok(parsed.source_path.length > 0);
  await rm(dest, { recursive: true, force: true });
});

test("second install promotes previous installed_sha to previous_sha", async () => {
  const dest = join(tmpdir(), `pdx-inst2-${Date.now()}`);
  await mkdir(dest, { recursive: true });
  spawnSync("node", [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest], {
    cwd: pluginRoot,
  });
  const first = JSON.parse(await readFile(join(dest, ".paradius-install-state.json"), "utf8"));
  spawnSync("node", [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest], {
    cwd: pluginRoot,
  });
  const second = JSON.parse(await readFile(join(dest, ".paradius-install-state.json"), "utf8"));
  assert.equal(second.previous_sha, first.installed_sha);
  await rm(dest, { recursive: true, force: true });
});
