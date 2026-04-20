import assert from "node:assert/strict";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diskSweep } from "../../dist/lib/disk-sweep.mjs";

test("removes attachment files not listed in manifest.json", async () => {
  const cwd = join(tmpdir(), `pdx-as-${Date.now()}`);
  const attDir = join(cwd, ".cursor-session/attachments/sess-x");
  await mkdir(attDir, { recursive: true });
  await writeFile(join(attDir, "good.png"), "g");
  await writeFile(join(attDir, "orphan.png"), "o");
  await writeFile(
    join(attDir, "manifest.json"),
    JSON.stringify({
      entries: [{ n: 1, file: "good.png", desc: "g", ts: new Date().toISOString(), size: 1 }],
    }),
  );
  await diskSweep(cwd);
  const files = await readdir(attDir);
  assert.ok(files.includes("good.png"));
  assert.ok(!files.includes("orphan.png"));
  await rm(cwd, { recursive: true });
});
