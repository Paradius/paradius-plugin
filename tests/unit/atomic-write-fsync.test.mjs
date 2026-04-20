import assert from "node:assert/strict";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { __setFsyncHook, atomicWrite } from "../../dist/lib/atomic-write.mjs";

test("atomicWrite calls fsync on tmp file before rename", async () => {
  const cwd = join(tmpdir(), `pdx-aw-${Date.now()}-${Math.random()}`);
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  const calls = [];
  __setFsyncHook(async (kind, path) => {
    calls.push({ kind, path });
  });
  await atomicWrite(target, '{"a":1}');
  const body = await readFile(target, "utf8");
  assert.equal(body, '{"a":1}');
  assert.ok(
    calls.some((c) => c.kind === "tmp"),
    `expected tmp fsync, got ${JSON.stringify(calls)}`,
  );
  __setFsyncHook(null);
  await rm(cwd, { recursive: true });
});

test("atomicWrite best-effort fsyncs parent dir (does not throw if unavailable)", async () => {
  const cwd = join(tmpdir(), `pdx-aw2-${Date.now()}-${Math.random()}`);
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  await atomicWrite(target, "ok");
  const body = await readFile(target, "utf8");
  assert.equal(body, "ok");
  await rm(cwd, { recursive: true });
});
