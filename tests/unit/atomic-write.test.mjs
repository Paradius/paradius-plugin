import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { atomicWrite } from "../../dist/lib/atomic-write.mjs";

describe("atomicWrite", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-atomic-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes target and leaves no tmp files after success", async () => {
    const target = join(dir, "out.json");
    await atomicWrite(target, '{"x":1}\n');
    const names = await readdir(dir);
    assert.ok(names.includes("out.json"));
    assert.ok(!names.some((n) => n.includes(".tmp-")), `unexpected tmp: ${names.join(",")}`);
    assert.equal(await readFile(target, "utf8"), '{"x":1}\n');
  });
});
