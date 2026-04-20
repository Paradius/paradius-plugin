import assert from "node:assert/strict";
import { test } from "node:test";
import { extractKnowledgePacks } from "../../../scripts/lib/gen-overview/extract-knowledge-packs.mjs";

test("extractKnowledgePacks enumerates packs by directory", async () => {
  const snap = await extractKnowledgePacks();
  const ks = snap.find((p) => p.name === "kotlin-spring");
  assert.ok(ks, "kotlin-spring pack exists");
  assert.ok(ks.miniGuideCount >= 5, "expect ≥5 mini-guides");
  assert.ok(ks.hasIndex, "_index.md present");
  assert.ok(ks.hasOverview, "OVERVIEW.md present");
});

test("extractKnowledgePacks separates overview/_index from mini-guides", async () => {
  const snap = await extractKnowledgePacks();
  const ks = snap.find((p) => p.name === "kotlin-spring");
  assert.ok(!ks.files.includes("_index.md"));
  assert.ok(!ks.files.includes("OVERVIEW.md"));
});

test("extractKnowledgePacks covers design-patterns", async () => {
  const snap = await extractKnowledgePacks();
  const dp = snap.find((p) => p.name === "design-patterns");
  assert.ok(dp);
  assert.ok(dp.miniGuideCount >= 15, "≥15 design-pattern mini-guides");
});
