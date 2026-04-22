import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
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

test("paradius-install rewrites mcp.json script args to absolute paths rooted at dest", async () => {
  const dest = join(tmpdir(), `pdx-mcp-${Date.now()}`);
  await mkdir(dest, { recursive: true });
  const r = spawnSync(
    "node",
    [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest],
    { cwd: pluginRoot },
  );
  assert.equal(r.status, 0, r.stderr.toString());
  const mcp = JSON.parse(await readFile(join(dest, "mcp.json"), "utf8"));
  const servers = mcp.mcpServers ?? {};
  assert.ok(Object.keys(servers).length > 0, "expected at least one mcp server");
  const scriptExt = /\.(mjs|cjs|js)$/;
  for (const [name, cfg] of Object.entries(servers)) {
    const args = Array.isArray(cfg?.args) ? cfg.args : [];
    for (const arg of args) {
      if (typeof arg !== "string") continue;
      if (arg.startsWith("-")) continue;
      if (!scriptExt.test(arg)) continue;
      assert.ok(isAbsolute(arg), `[${name}] expected absolute path, got ${arg}`);
      assert.ok(arg.startsWith(dest), `[${name}] expected path under ${dest}, got ${arg}`);
    }
  }
  await rm(dest, { recursive: true, force: true });
});

test("rewriteMcpAbsolutePaths is idempotent on a second install", async () => {
  const dest = join(tmpdir(), `pdx-mcp2-${Date.now()}`);
  await mkdir(dest, { recursive: true });
  spawnSync("node", [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest], {
    cwd: pluginRoot,
  });
  const first = await readFile(join(dest, "mcp.json"), "utf8");
  spawnSync("node", [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest], {
    cwd: pluginRoot,
  });
  const second = await readFile(join(dest, "mcp.json"), "utf8");
  assert.equal(first, second, "mcp.json should be byte-identical on idempotent reinstall");
  await rm(dest, { recursive: true, force: true });
});

test("paradius-install pins PARADIUS_DEV_REPO env on every mcp server", async () => {
  const dest = join(tmpdir(), `pdx-mcp-env-${Date.now()}`);
  await mkdir(dest, { recursive: true });
  const r = spawnSync(
    "node",
    [resolve(pluginRoot, "scripts/paradius-install.mjs"), "--dest", dest],
    { cwd: pluginRoot },
  );
  assert.equal(r.status, 0, r.stderr.toString());
  const mcp = JSON.parse(await readFile(join(dest, "mcp.json"), "utf8"));
  const servers = mcp.mcpServers ?? {};
  assert.ok(Object.keys(servers).length > 0, "expected at least one mcp server");
  for (const [name, cfg] of Object.entries(servers)) {
    assert.ok(cfg && typeof cfg === "object", `[${name}] expected object config`);
    assert.ok(cfg.env && typeof cfg.env === "object", `[${name}] expected env object`);
    assert.equal(
      cfg.env.PARADIUS_DEV_REPO,
      pluginRoot,
      `[${name}] expected PARADIUS_DEV_REPO to equal the source checkout`,
    );
  }
  await rm(dest, { recursive: true, force: true });
});
