import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { regenerateOverview } from "../../../scripts/lib/gen-overview/index.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const overviewPath = resolve(pluginRoot, "assets/docs/paradius/OVERVIEW.md");

test("regenerateOverview is idempotent on the canonical file", async () => {
  const original = await readFile(overviewPath, "utf8");
  const once = await regenerateOverview(original);
  const twice = await regenerateOverview(once);
  assert.equal(once, twice, "second run produces identical output");
});

test("regenerateOverview replaces all declared sections", async () => {
  const doc = [
    "# OVERVIEW",
    "",
    '<!-- paradius:gen section="roles-summary" -->',
    "OLD",
    "<!-- /paradius:gen -->",
    "",
    '<!-- paradius:gen section="hooks" -->',
    "OLD",
    "<!-- /paradius:gen -->",
  ].join("\n");
  const out = await regenerateOverview(doc);
  assert.doesNotMatch(out, /(?<=section="roles-summary" -->\n)OLD\n/);
  assert.doesNotMatch(out, /(?<=section="hooks" -->\n)OLD\n/);
});

test("regenerateOverview leaves text outside markers untouched", async () => {
  const doc = [
    "prose line 1",
    '<!-- paradius:gen section="hooks" -->',
    "OLD",
    "<!-- /paradius:gen -->",
    "prose line 2",
  ].join("\n");
  const out = await regenerateOverview(doc);
  assert.match(out, /^prose line 1\n/m);
  assert.match(out, /\nprose line 2$/m);
});
