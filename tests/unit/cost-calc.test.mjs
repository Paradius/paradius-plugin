import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatchCostUsd, inferModelKey, ticketSavings } from "../../dist/lib/cost-calc.mjs";

test("dispatchCostUsd applies per-model pricing", () => {
  const c = dispatchCostUsd("SONNET", { input: 1_000_000, output: 0, cacheRead: 0 });
  assert.ok(Math.abs(c - 3) < 0.01, `got ${c}`);
});

test("ticketSavings computes estimated manual vs actual", () => {
  const r = ticketSavings({
    subtasksCount: 10,
    dispatchCostsUsd: 1.5,
    humanRateUsdPerHour: 80,
    humanHoursPerSubtask: 1.5,
  });
  assert.equal(r.estimated_manual_cost_usd, 1200);
  assert.equal(r.actual_paradius_cost_usd, 1.5);
  assert.equal(r.savings_per_ticket_usd, 1198.5);
});

test("ticketSavings clamps negative savings into a signed number (not dropped)", () => {
  const r = ticketSavings({
    subtasksCount: 1,
    dispatchCostsUsd: 500,
    humanRateUsdPerHour: 80,
    humanHoursPerSubtask: 1.5,
  });
  assert.ok(r.savings_per_ticket_usd < 0);
});

test("inferModelKey falls back to SONNET for undefined (back-compat with legacy rows)", () => {
  assert.equal(inferModelKey(undefined), "SONNET");
});

test("inferModelKey classifies persisted model ids correctly", () => {
  assert.equal(inferModelKey("composer-2"), "COMPOSER");
  assert.equal(inferModelKey("claude-4.6-sonnet-medium-thinking"), "SONNET");
  assert.equal(inferModelKey("claude-4.5-sonnet-thinking"), "SONNET");
  assert.equal(inferModelKey("claude-opus-4"), "OPUS");
});
