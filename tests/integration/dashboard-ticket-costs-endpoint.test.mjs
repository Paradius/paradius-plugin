import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { createDashboardServer } from "../../dist/dashboard/server.mjs";

test("/api/ticket-costs returns per-session costs + savings", async () => {
  const cwd = join(tmpdir(), `pdx-tc-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await writeBudget(cwd, "sess-x", {
    session_id: "sess-x",
    started_at: "2026-04-12T00:00:00Z",
    dispatches: [
      {
        id: "d1",
        role: "implementer",
        model: "SONNET",
        tier: "executor",
        status: "ok",
        started_at: "2026-04-12T00:00:00Z",
        ended_at: "2026-04-12T00:00:00Z",
        tokens_in: 100_000,
        tokens_out: 20_000,
        cache_read: 0,
      },
    ],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p1",
      subtasks: Array.from({ length: 5 }, (_, i) => ({
        id: `t${i}`,
        title: "x",
        status: "done",
        decisions: [],
      })),
    },
  });
  const s = await createDashboardServer({ cwd });
  try {
    const r = await fetch(`${s.url}/api/ticket-costs`, {
      headers: { Authorization: `Bearer ${s.token}` },
    });
    const body = await r.json();
    assert.ok(Array.isArray(body.rows));
    assert.equal(body.rows.length, 1);
    const row = body.rows[0];
    assert.equal(row.session_id, "sess-x");
    assert.equal(row.subtasks_count, 5);
    assert.equal(row.estimated_manual_cost_usd, 600);
    assert.ok(Math.abs(row.actual_paradius_cost_usd - 0.6) < 0.01);
    assert.ok(row.savings_per_ticket_usd > 598);
    // Leverage receipt fields must be surfaced on the API payload (P1).
    assert.ok(typeof row.cost_if_opus_only_usd === "number");
    assert.ok(typeof row.cost_if_sonnet_only_usd === "number");
    assert.ok(row.cost_if_opus_only_usd > row.actual_paradius_cost_usd);
    assert.ok(row.cost_if_sonnet_only_usd >= row.actual_paradius_cost_usd);
    assert.ok(
      row.leverage_vs_opus_x !== null && row.leverage_vs_opus_x > 1,
      `leverage_vs_opus_x should be >1, got ${row.leverage_vs_opus_x}`,
    );
    assert.ok(
      row.leverage_vs_sonnet_x !== null && row.leverage_vs_sonnet_x >= 1,
      `leverage_vs_sonnet_x should be >=1, got ${row.leverage_vs_sonnet_x}`,
    );
    assert.ok(body.totals, "response should include totals footer");
    assert.ok(typeof body.totals.cost_if_opus_only_usd === "number");
    assert.ok(typeof body.totals.leverage_vs_opus_x === "number");
  } finally {
    await s.close();
    await rm(cwd, { recursive: true });
  }
});
