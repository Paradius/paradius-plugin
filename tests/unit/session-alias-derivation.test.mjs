import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { listSessions, sessionDetail } from "../../dist/lib/metrics-queries.mjs";

function sessionNdjson(id, opts = {}) {
  const { task, includeTask = true, extraMcp = [] } = opts;
  const mcp = {
    ts: "2020-01-01T10:00:00.000Z",
    event: "mcp.dispatch.start",
    sessionId: id,
    dispatchId: "d1",
    parentId: null,
    role: "explore",
    tier: "executor",
  };
  if (includeTask) mcp.task = task ?? "default task for alias tests";
  const lines = [
    JSON.stringify({
      ts: "2020-01-01T09:00:00.000Z",
      event: "hook.sessionStart",
      sessionId: id,
      profile: "p1",
    }),
    JSON.stringify(mcp),
  ];
  for (const row of extraMcp) {
    lines.push(typeof row === "string" ? row : JSON.stringify(row));
  }
  return lines;
}

describe("session alias derivation", () => {
  let dir;
  const log = async (lines) => {
    const logDir = join(dir, ".cursor-session", "logs-test");
    await mkdir(logDir, { recursive: true });
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-alias-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("uses budget active_plan.title when present", async () => {
    const id = "sess-budget-title";
    await log(sessionNdjson(id));
    const budgetDir = join(dir, ".cursor-session", "budget");
    await mkdir(budgetDir, { recursive: true });
    await writeFile(
      join(budgetDir, `${id}.json`),
      JSON.stringify({
        session_id: id,
        started_at: "2020-01-01T00:00:00.000Z",
        active_plan: {
          path: "plan.md",
          planner_dispatch_id: "p1",
          subtasks: [],
          title: "  Plan from budget  ",
        },
      }),
      "utf8",
    );
    const { items } = await listSessions(dir);
    const row = items.find((i) => i.sessionId === id);
    assert.ok(row);
    assert.equal(row.alias, "Plan from budget");
    const d = await sessionDetail(dir, id);
    assert.equal(d?.summary.alias, "Plan from budget");
  });

  it("uses first breadcrumb when no plan title", async () => {
    const id = "sess-crumb";
    const lines = [
      ...sessionNdjson(id, { task: "z", includeTask: true }),
      JSON.stringify({
        ts: "2020-01-01T10:30:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: id,
        dispatchId: "d1",
        role: "explore",
        status: "ok",
        tokensOut: 0,
      }),
    ];
    await log(lines);
    const crumbs = join(dir, ".cursor-session", id, "breadcrumbs");
    await mkdir(crumbs, { recursive: true });
    await writeFile(
      join(crumbs, "001-dispatch.md"),
      [
        "dispatchId: d1",
        "role: implementer",
        "ts: 2020-01-01T10:00:00.000Z",
        "",
        "Hello **body** and more text that goes past sixty characters in the stripped markdown body",
      ].join("\n"),
      "utf8",
    );
    const { items } = await listSessions(dir);
    const row = items.find((i) => i.sessionId === id);
    assert.ok(row);
    assert.ok(row.alias);
    assert.ok(row.alias.startsWith("implementer"));
    const d = await sessionDetail(dir, id);
    assert.equal(row.alias, d?.summary.alias);
  });

  it("uses first mcp.dispatch.start task when no title or breadcrumb", async () => {
    const id = "sess-task";
    const t = "x".repeat(100);
    await log(sessionNdjson(id, { task: t, includeTask: true }));
    const { items } = await listSessions(dir);
    const row = items.find((i) => i.sessionId === id);
    assert.equal(row?.alias, t.slice(0, 60));
  });

  it("omits alias when no title, no breadcrumbs, and no task on dispatch start", async () => {
    const id = "sess-bare";
    const lines = sessionNdjson(id, { includeTask: false, extraMcp: [] });
    await log(lines);
    const { items } = await listSessions(dir);
    const row = items.find((i) => i.sessionId === id);
    assert.equal(row?.alias, undefined);
    const d = await sessionDetail(dir, id);
    assert.equal(d?.summary.alias, undefined);
  });
});
