import assert from "node:assert/strict";
import { mkdir, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diskSweep } from "../../dist/lib/disk-sweep.mjs";

test("removes *.tmp-* older than 10 minutes", async () => {
  const cwd = join(tmpdir(), `pdx-ds-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/sess-x"), { recursive: true });
  await writeFile(join(cwd, ".cursor-session/sess-x/budget.json.tmp-12345-abcd"), "x");
  await writeFile(join(cwd, ".cursor-session/sess-x/budget.json.tmp-99999-wxyz"), "x");
  const old = new Date(Date.now() - 20 * 60_000);
  await utimes(join(cwd, ".cursor-session/sess-x/budget.json.tmp-12345-abcd"), old, old);
  await diskSweep(cwd);
  const files = await readdir(join(cwd, ".cursor-session/sess-x"));
  assert.ok(!files.includes("budget.json.tmp-12345-abcd"));
  assert.ok(files.includes("budget.json.tmp-99999-wxyz"));
  await rm(cwd, { recursive: true });
});
