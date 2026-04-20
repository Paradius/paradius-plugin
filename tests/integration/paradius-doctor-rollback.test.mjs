import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("paradius-doctor --rollback requires previous_sha", async () => {
  const dir = join(tmpdir(), `pdx-rb-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, ".paradius-install-state.json"),
    JSON.stringify({
      version: 1,
      installed_sha: "a".repeat(40),
      previous_sha: null,
      installed_at: new Date().toISOString(),
      source_path: "/dev",
      tool_version: "2.0.0",
    }),
  );
  const r = spawnSync("node", [resolve(pluginRoot, "scripts/paradius-doctor.mjs"), "--rollback"], {
    env: { ...process.env, PARADIUS_INSTALL_DIR: dir, PARADIUS_DEV_REPO: pluginRoot },
    cwd: pluginRoot,
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr.toString(), /previous_sha is null/i);
  await rm(dir, { recursive: true, force: true });
});
