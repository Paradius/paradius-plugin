import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  INSTALL_STATE_FILENAME,
  InstallStateSchema,
  readInstallState,
  writeInstallState,
} from "../../dist/lib/install-state.mjs";

let dir;
test.beforeEach(async () => {
  dir = join(tmpdir(), `pdx-is-${Date.now()}-${Math.random()}`);
  await mkdir(dir, { recursive: true });
});
test.afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("write + read roundtrip with version 1", async () => {
  const p = await writeInstallState(dir, {
    installed_sha: "a".repeat(40),
    previous_sha: null,
    source_path: "/home/x/.paradius/dev-repo",
    tool_version: "2.0.0",
  });
  assert.equal(p, join(dir, INSTALL_STATE_FILENAME));
  const { kind, data } = await readInstallState(dir);
  assert.equal(kind, "present");
  assert.equal(data.version, 1);
  assert.equal(data.installed_sha, "a".repeat(40));
});

test("absent state returns kind=absent (not an error)", async () => {
  const r = await readInstallState(dir);
  assert.equal(r.kind, "absent");
});

test("previous_sha moves forward: after install N, previous_sha = SHA of install N-1", async () => {
  await writeInstallState(dir, {
    installed_sha: "a".repeat(40),
    previous_sha: null,
    source_path: "/x",
    tool_version: "2.0.0",
  });
  await writeInstallState(dir, {
    installed_sha: "b".repeat(40),
    previous_sha: "a".repeat(40),
    source_path: "/x",
    tool_version: "2.0.1",
  });
  const r = await readInstallState(dir);
  assert.equal(r.kind, "present");
  assert.equal(r.data.installed_sha, "b".repeat(40));
  assert.equal(r.data.previous_sha, "a".repeat(40));
});

test("corrupt JSON is reported as kind=corrupt", async () => {
  const { writeFile } = await import("node:fs/promises");
  await writeFile(join(dir, INSTALL_STATE_FILENAME), "not json");
  const r = await readInstallState(dir);
  assert.equal(r.kind, "corrupt");
});

test("schema rejects short installed_sha (<40 chars)", () => {
  const res = InstallStateSchema.safeParse({
    version: 1,
    installed_sha: "abc",
    previous_sha: null,
    installed_at: new Date().toISOString(),
    source_path: "/x",
    tool_version: "2.0.0",
  });
  assert.equal(res.success, false);
});
