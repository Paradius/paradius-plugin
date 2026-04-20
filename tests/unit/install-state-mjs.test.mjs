import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { INSTALL_STATE_FILENAME, readInstallState } from "../../scripts/lib/install-state.mjs";

let dir;
beforeEach(async () => {
  dir = join(tmpdir(), `pdx-ismjs-${Date.now()}-${Math.random()}`);
  await mkdir(dir, { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("readInstallState returns corrupt when installed_sha is not hex40", async () => {
  const bad = {
    version: 1,
    installed_sha: "not-a-sha",
    previous_sha: null,
    installed_at: new Date().toISOString(),
    source_path: "/x",
    tool_version: "2.0.0",
  };
  await writeFile(join(dir, INSTALL_STATE_FILENAME), JSON.stringify(bad), "utf8");
  const r = await readInstallState(dir);
  assert.equal(r.kind, "corrupt");
  assert.match(r.error, /installed_sha/i);
});

test("readInstallState accepts valid payload", async () => {
  const ok = {
    version: 1,
    installed_sha: "a".repeat(40),
    previous_sha: null,
    installed_at: new Date().toISOString(),
    source_path: "/x",
    tool_version: "2.0.0",
  };
  await writeFile(join(dir, INSTALL_STATE_FILENAME), JSON.stringify(ok), "utf8");
  const r = await readInstallState(dir);
  assert.equal(r.kind, "present");
  assert.equal(r.data.installed_sha, "a".repeat(40));
});
