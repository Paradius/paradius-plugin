import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { withFileLock } from "../../dist/lib/file-lock.mjs";

test("tolerates legacy lockfile (bare PID string) — breaks if PID dead", async () => {
  const cwd = join(tmpdir(), `pdx-fll-${Date.now()}`);
  await mkdir(cwd, { recursive: true });
  const target = join(cwd, "data.json");
  await writeFile(`${target}.lock`, "999999999");
  let ran = false;
  await withFileLock(target, async () => {
    ran = true;
  });
  assert.equal(ran, true);
  await rm(cwd, { recursive: true });
});
