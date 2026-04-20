import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("budget stays valid (or recoverable) after simulated kill -9 mid-atomicWrite", async () => {
  const cwd = join(tmpdir(), `pdx-crash-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const modHref = new URL("../../dist/lib/atomic-write.mjs", import.meta.url).href;
  const target = join(cwd, "budget.json");
  const child = spawn(
    "node",
    [
      "--input-type=module",
      "-e",
      `
import { atomicWrite, __setFsyncHook } from ${JSON.stringify(modHref)};
__setFsyncHook(async (kind) => {
  if (kind === "tmp") process.abort();
});
await atomicWrite(${JSON.stringify(target)}, '{"a":1}');
`,
    ],
    { stdio: "inherit" },
  );
  const code = await new Promise((res) => child.on("exit", res));
  assert.ok(code !== 0);
  const files = await readdir(cwd);
  assert.ok(!files.includes("budget.json"), "budget.json must not exist after crash pre-rename");
  await rm(cwd, { recursive: true });
});
