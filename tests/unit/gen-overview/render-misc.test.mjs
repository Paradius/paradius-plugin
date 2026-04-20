import assert from "node:assert/strict";
import { test } from "node:test";
import { renderEnvVars } from "../../../scripts/lib/gen-overview/render-env-vars.mjs";
import { renderKnowledgePacks } from "../../../scripts/lib/gen-overview/render-knowledge-packs.mjs";
import { renderModels } from "../../../scripts/lib/gen-overview/render-models.mjs";
import { renderScripts } from "../../../scripts/lib/gen-overview/render-scripts.mjs";

test("renderModels lists aliases and ids", () => {
  const out = renderModels({
    aliases: ["SONNET", "COMPOSER"],
    ids: { SONNET: "claude-4.6-sonnet", COMPOSER: "composer-2" },
    aliasCount: 2,
  });
  assert.match(out, /\*\*Model aliases: 2\*\*/);
  assert.match(out, /\| `SONNET` \| `claude-4.6-sonnet` \|/);
  assert.match(out, /No Opus/);
});

test("renderKnowledgePacks lists packs with counts", () => {
  const out = renderKnowledgePacks([
    {
      name: "kotlin-spring",
      miniGuideCount: 9,
      files: [],
      hasIndex: true,
      hasOverview: true,
    },
    {
      name: "design-patterns",
      miniGuideCount: 22,
      files: [],
      hasIndex: false,
      hasOverview: false,
    },
  ]);
  assert.match(out, /\| `kotlin-spring` \| 9 \| yes \| yes \|/);
  assert.match(out, /\| `design-patterns` \| 22 \| no \| no \|/);
});

test("renderEnvVars groups by name", () => {
  const out = renderEnvVars([
    { name: "PARADIUS_SESSION_ID", readers: ["dist/hooks/session-start.mjs"] },
  ]);
  assert.match(out, /\| `PARADIUS_SESSION_ID` \| `dist\/hooks\/session-start.mjs` \|/);
});

test("renderScripts tabulates pnpm scripts", () => {
  const out = renderScripts({
    scripts: {
      "paradius-install": "node scripts/…",
      "paradius-analytics": "node dist/…",
    },
  });
  assert.match(out, /\| `paradius-install` \|/);
  assert.match(out, /\| `paradius-analytics` \|/);
});
