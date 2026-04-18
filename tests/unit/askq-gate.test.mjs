import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { isConfirmedWithinTtl, recordConfirmation } from "../../dist/lib/askq-gate.mjs";

describe("askq-gate", () => {
  let dir;
  let file;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "askq-"));
    file = join(dir, "askq-state.json");
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns false when file missing", async () => {
    assert.equal(await isConfirmedWithinTtl(file, 60_000), false);
  });

  it("returns true within TTL", async () => {
    await recordConfirmation(file);
    assert.equal(await isConfirmedWithinTtl(file, 60_000), true);
  });

  it("returns false outside TTL", async () => {
    await writeFile(file, JSON.stringify({ last_confirmed_at: Date.now() - 120_000 }));
    assert.equal(await isConfirmedWithinTtl(file, 60_000), false);
  });

  it("ignores corrupt JSON (returns false)", async () => {
    await writeFile(file, "not json");
    assert.equal(await isConfirmedWithinTtl(file, 60_000), false);
  });
});
