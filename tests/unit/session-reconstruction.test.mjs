import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { formatSessionMarkdown, reconstruct } from "../../dist/lib/session-reconstruction.mjs";

const FIXTURE_ID = "fixture-sess";

function budgetFixture() {
  return {
    session_id: FIXTURE_ID,
    started_at: "2026-04-15T14:00:00.000Z",
    dispatches_count: 3,
    tokens_accumulated: { input: 34000, output: 8200, cacheRead: 0 },
    caps: { max_dispatches_session: 10, max_tokens_warning: 500000 },
    per_role_counts: {},
    dispatches: [
      {
        id: "coord-1",
        role: "planner",
        tier: "coordinator",
        tokens_in: 100,
        tokens_out: 50,
        started_at: "2026-04-15T14:01:00.000Z",
        ended_at: "2026-04-15T14:02:00.000Z",
        status: "ok",
      },
      {
        id: "exec-1",
        parent_id: "coord-1",
        role: "explore",
        tier: "executor",
        tokens_in: 200,
        tokens_out: 100,
        started_at: "2026-04-15T14:02:01.000Z",
        ended_at: "2026-04-15T14:03:00.000Z",
        status: "ok",
      },
      {
        id: "exec-2",
        parent_id: "coord-1",
        role: "implementer",
        tier: "executor",
        tokens_in: 300,
        tokens_out: 150,
        started_at: "2026-04-15T14:03:01.000Z",
        ended_at: "2026-04-15T14:04:00.000Z",
        status: "ok",
      },
    ],
  };
}

describe("reconstruct", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-reconstruct-"));
    const cwd = root;
    await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
    await writeFile(
      join(cwd, ".cursor-session", "budget", `${FIXTURE_ID}.json`),
      `${JSON.stringify(budgetFixture(), null, 2)}\n`,
    );
    const bc = join(cwd, ".cursor-session", FIXTURE_ID, "breadcrumbs");
    await mkdir(bc, { recursive: true });
    await writeFile(
      join(bc, "001-dispatch-planner-x.md"),
      [
        "role: planner",
        "task: Add role X",
        "decision: Chose sonnet over composer-2 for planner role",
        "",
      ].join("\n"),
    );
    await writeFile(
      join(bc, "002-dispatch-explore-y.md"),
      ["role: explore", "task: Read roles", ""].join("\n"),
    );
    await writeFile(
      join(bc, "003-dispatch-implementer-z.md"),
      [
        "role: implementer",
        "task: Write role",
        "decision: Skipped E2E test (existing coverage sufficient)",
        "",
      ].join("\n"),
    );
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("builds tree, budget totals, and decisions from fixture", async () => {
    const summary = await reconstruct(FIXTURE_ID, { cwd: root });
    assert.equal(summary.sessionId, FIXTURE_ID);
    assert.equal(summary.dispatches.length, 1);
    assert.equal(summary.dispatches[0].children.length, 2);
    assert.equal(summary.budget.tokensIn, 34000);
    assert.equal(summary.budget.tokensOut, 8200);
    assert.ok(summary.decisions.some((d) => d.includes("sonnet")));
    assert.ok(summary.decisions.some((d) => d.includes("E2E")));
    const md = formatSessionMarkdown(summary);
    assert.match(md, /Session fixture-sess/);
    assert.match(md, /tokens_in: 34,000/);
  });
});
