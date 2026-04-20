import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeBudget } from "../../dist/config/budget.mjs";
import { dispatchCostUsd } from "../../dist/lib/cost-calc.mjs";
import { ticketCosts } from "../../dist/lib/metrics-queries.mjs";

describe("ticketCosts classifies dispatches by persisted model", () => {
  let cwd;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-tc-model-"));
    await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("uses COMPOSER pricing for composer-2 entries instead of defaulting to SONNET", async () => {
    const tokens = { input: 1_000_000, output: 0, cacheRead: 0 };
    await writeBudget(cwd, "mixed", {
      session_id: "mixed",
      started_at: "2026-04-20T00:00:00Z",
      dispatches: [
        {
          id: "d-composer",
          role: "implementer",
          tier: "executor",
          model: "composer-2",
          status: "ok",
          started_at: "2026-04-20T00:00:00Z",
          ended_at: "2026-04-20T00:00:01Z",
          tokens_in: tokens.input,
          tokens_out: tokens.output,
          cache_read: 0,
        },
      ],
    });
    const { rows } = await ticketCosts(cwd);
    assert.equal(rows.length, 1);
    const expected = dispatchCostUsd("COMPOSER", tokens);
    assert.ok(
      Math.abs(rows[0].actual_paradius_cost_usd - Math.round(expected * 100) / 100) < 0.01,
      `composer row should cost ${expected} USD, got ${rows[0].actual_paradius_cost_usd}`,
    );
    const sonnetExpected = dispatchCostUsd("SONNET", tokens);
    assert.ok(
      rows[0].actual_paradius_cost_usd < sonnetExpected - 0.5,
      `composer row must NOT be priced as sonnet (${sonnetExpected} USD)`,
    );
  });

  it("surfaces leverage baselines (If Opus / If Sonnet / ratios) on each row", async () => {
    // 1 Composer dispatch of 1M input tokens.
    // actual  = $0.60 (composer input)
    // opus    = $15.00
    // sonnet  = $3.00
    // ratios  = 25.0× vs Opus, 5.0× vs Sonnet (rounded to 1 decimal)
    const tokens = { input: 1_000_000, output: 0, cacheRead: 0 };
    await writeBudget(cwd, "lev", {
      session_id: "lev",
      started_at: "2026-04-20T00:00:00Z",
      dispatches: [
        {
          id: "d-composer",
          role: "implementer",
          tier: "executor",
          model: "composer-2",
          status: "ok",
          started_at: "2026-04-20T00:00:00Z",
          ended_at: "2026-04-20T00:00:01Z",
          tokens_in: tokens.input,
          tokens_out: tokens.output,
          cache_read: 0,
        },
      ],
    });
    const { rows, totals } = await ticketCosts(cwd);
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.ok(Math.abs(row.cost_if_opus_only_usd - 15.0) < 0.02);
    assert.ok(Math.abs(row.cost_if_sonnet_only_usd - 3.0) < 0.02);
    assert.equal(row.leverage_vs_opus_x, 25.0);
    assert.equal(row.leverage_vs_sonnet_x, 5.0);
    // Totals footer mirrors the single-row values.
    assert.ok(totals);
    assert.equal(totals.leverage_vs_opus_x, 25.0);
    assert.equal(totals.leverage_vs_sonnet_x, 5.0);
  });

  it("respects mixed models across dispatches within the same session", async () => {
    const t = { input: 1_000_000, output: 0, cacheRead: 0 };
    await writeBudget(cwd, "mix", {
      session_id: "mix",
      started_at: "2026-04-20T00:00:00Z",
      dispatches: [
        {
          id: "d1",
          role: "implementer",
          tier: "executor",
          model: "composer-2",
          status: "ok",
          started_at: "2026-04-20T00:00:00Z",
          ended_at: "2026-04-20T00:00:01Z",
          tokens_in: t.input,
          tokens_out: 0,
          cache_read: 0,
        },
        {
          id: "d2",
          role: "planner",
          tier: "coordinator",
          model: "claude-4.6-sonnet-medium-thinking",
          status: "ok",
          started_at: "2026-04-20T00:00:00Z",
          ended_at: "2026-04-20T00:00:02Z",
          tokens_in: t.input,
          tokens_out: 0,
          cache_read: 0,
        },
        {
          id: "d3",
          role: "verifier",
          tier: "executor",
          status: "ok",
          started_at: "2026-04-20T00:00:00Z",
          ended_at: "2026-04-20T00:00:03Z",
          tokens_in: t.input,
          tokens_out: 0,
          cache_read: 0,
        },
      ],
    });
    const { rows } = await ticketCosts(cwd);
    assert.equal(rows.length, 1);
    const expected =
      dispatchCostUsd("COMPOSER", t) + dispatchCostUsd("SONNET", t) + dispatchCostUsd("SONNET", t);
    assert.ok(
      Math.abs(rows[0].actual_paradius_cost_usd - Math.round(expected * 100) / 100) < 0.02,
      `mix row should cost ~${expected} USD, got ${rows[0].actual_paradius_cost_usd}`,
    );
  });
});
