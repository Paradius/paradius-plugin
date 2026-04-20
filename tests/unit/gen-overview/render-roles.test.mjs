import assert from "node:assert/strict";
import { test } from "node:test";
import {
  renderRolesCatalog,
  renderRolesTierSummary,
} from "../../../scripts/lib/gen-overview/render-roles.mjs";

const fixture = {
  totalCount: 23,
  coordinatorCount: 2,
  executorCount: 21,
  entries: [
    {
      name: "planner",
      tier: "coordinator",
      model: "SONNET",
      mcps: ["paradius"],
      rules: ["core"],
    },
    {
      name: "implementer",
      tier: "executor",
      model: "SONNET",
      mcps: [],
      rules: ["core"],
    },
    {
      name: "code-reviewer",
      tier: "executor",
      model: "COMPOSER",
      mcps: [],
      rules: ["core"],
    },
  ],
  groups: {
    core: [
      {
        name: "implementer",
        tier: "executor",
        model: "SONNET",
        mcps: [],
        rules: ["core"],
      },
      {
        name: "code-reviewer",
        tier: "executor",
        model: "COMPOSER",
        mcps: [],
        rules: ["core"],
      },
    ],
    flutter: [],
    "kotlin-spring": [],
    "plugin-internal": [
      {
        name: "planner",
        tier: "coordinator",
        model: "SONNET",
        mcps: ["paradius"],
        rules: ["core"],
      },
    ],
  },
};

test("renderRolesTierSummary produces a 2-column markdown table", () => {
  const out = renderRolesTierSummary(fixture);
  assert.match(out, /\| Tier \| Count \|/);
  assert.match(out, /\| Coordinator \| 2 \|/);
  assert.match(out, /\| Executor \| 21 \|/);
  assert.match(out, /\*\*Total: 23 roles\*\*/);
});

test("renderRolesCatalog groups roles by profile family", () => {
  const out = renderRolesCatalog(fixture);
  assert.match(out, /### core/);
  assert.match(out, /### plugin-internal/);
  assert.match(out, /\| Role \| Tier \| Model \| MCPs \|/);
  assert.match(out, /\| `planner` \| coordinator \| SONNET \| `paradius` \|/);
});

test("renderers are pure: same input yields same output", () => {
  const a = renderRolesTierSummary(fixture);
  const b = renderRolesTierSummary(fixture);
  assert.equal(a, b);
});
