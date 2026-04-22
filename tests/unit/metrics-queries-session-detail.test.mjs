import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { sessionDetail } from "../../dist/lib/metrics-queries.mjs";

describe("sessionDetail", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-sd-"));
    const logDir = join(dir, ".cursor-session", "logs-test");
    const sessDir = join(dir, ".cursor-session", "sess1");
    const crumbs = join(sessDir, "breadcrumbs");
    await mkdir(logDir, { recursive: true });
    await mkdir(crumbs, { recursive: true });
    const lines = [
      JSON.stringify({
        ts: "2026-01-10T10:00:00.000Z",
        event: "hook.sessionStart",
        sessionId: "sess1",
        profile: "simpl",
      }),
      JSON.stringify({
        ts: "2026-01-10T10:01:00.000Z",
        event: "mcp.dispatch.start",
        sessionId: "sess1",
        dispatchId: "root1",
        parentId: null,
        role: "explore",
        tier: "executor",
      }),
      JSON.stringify({
        ts: "2026-01-10T10:02:00.000Z",
        event: "mcp.dispatch.start",
        sessionId: "sess1",
        dispatchId: "child1",
        parentId: "root1",
        role: "implementer",
        tier: "executor",
      }),
      JSON.stringify({
        ts: "2026-01-10T10:03:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: "sess1",
        dispatchId: "root1",
        role: "explore",
        status: "ok",
        durationMs: 100,
        tokensOut: 10,
      }),
      JSON.stringify({
        ts: "2026-01-10T10:04:00.000Z",
        event: "mcp.dispatch.end",
        sessionId: "sess1",
        dispatchId: "child1",
        role: "implementer",
        status: "ok",
        durationMs: 200,
        tokensOut: 20,
      }),
    ];
    await writeFile(join(logDir, "paradius.ndjson"), `${lines.join("\n")}\n`, "utf8");
    await writeFile(
      join(crumbs, "001-dispatch-explore.md"),
      [
        "dispatchId: root1",
        "role: explore",
        "ts: 2026-01-10T10:03:00.000Z",
        "decision: a",
        "decision: b",
        "",
        "body here",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      join(crumbs, "002-dispatch-impl.md"),
      [
        "dispatchId: child1",
        "role: implementer",
        "ts: 2026-01-10T10:04:00.000Z",
        "subtaskId: st-1",
        "",
        "x",
      ].join("\n"),
      "utf8",
    );
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("builds tree with one root and one child and two breadcrumbs", async () => {
    const d = await sessionDetail(dir, "sess1");
    assert.ok(d);
    assert.equal(d.tree.length, 1);
    assert.equal(d.tree[0].dispatchId, "root1");
    assert.equal(d.tree[0].children.length, 1);
    assert.equal(d.tree[0].children[0].dispatchId, "child1");
    assert.equal(d.breadcrumbs.length, 2);
    const b0 = d.breadcrumbs.find((b) => b.dispatchId === "root1");
    assert.ok(b0);
    assert.equal(b0.decisions.length, 2);
    const b1 = d.breadcrumbs.find((b) => b.dispatchId === "child1");
    assert.ok(b1);
    assert.equal(b1.subtaskId, "st-1");
  });

  it("includes plan content when plan.md exists", async () => {
    const planPath = join(dir, ".cursor-session", "sess1", "plan.md");
    await writeFile(planPath, "# Plan\nhello", "utf8");
    const d = await sessionDetail(dir, "sess1");
    assert.ok(d?.plan);
    assert.ok(d.plan.content.includes("hello"));
  });

  it("exposes activePlan from budget", async () => {
    const budgetDir = join(dir, ".cursor-session", "budget");
    await mkdir(budgetDir, { recursive: true });
    await writeFile(
      join(budgetDir, "sess1.json"),
      JSON.stringify({ session_id: "sess1", active_plan: { steps: [1] } }),
      "utf8",
    );
    const d = await sessionDetail(dir, "sess1");
    assert.deepEqual(d?.plan?.activePlan, { steps: [1] });
  });

  it("returns null for unknown session", async () => {
    const d = await sessionDetail(dir, "nope");
    assert.equal(d, null);
  });
});
