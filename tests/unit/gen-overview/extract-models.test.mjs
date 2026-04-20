import assert from "node:assert/strict";
import { test } from "node:test";
import { extractModels } from "../../../scripts/lib/gen-overview/extract-models.mjs";

test("extractModels returns alias→id map", async () => {
  const snap = await extractModels();
  assert.ok(snap.aliases.includes("SONNET"));
  assert.ok(snap.aliases.includes("COMPOSER"));
  assert.ok(!snap.aliases.includes("OPUS"), "no Opus in nested roles");
  assert.equal(typeof snap.ids.SONNET, "string");
});

test("extractModels counts aliases", async () => {
  const snap = await extractModels();
  assert.ok(snap.aliasCount >= 2 && snap.aliasCount <= 4);
});
