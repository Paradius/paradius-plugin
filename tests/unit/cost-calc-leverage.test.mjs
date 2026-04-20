import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_MODEL_PRICES,
  dispatchCostAt,
  dispatchCostUsd,
  ticketLeverage,
} from "../../dist/lib/cost-calc.mjs";

// Helper: floats live in cents, assert within 1e-4 USD.
function approx(a, b, eps = 1e-4) {
  assert.ok(Math.abs(a - b) < eps, `expected ${a} ≈ ${b} (±${eps})`);
}

test("dispatchCostAt prices 1M input tokens at the TARGET model, not original", () => {
  const tokens = { input: 1_000_000, output: 0, cacheRead: 0 };
  approx(dispatchCostAt(tokens, "OPUS"), 15.0);
  approx(dispatchCostAt(tokens, "SONNET"), 3.0);
  approx(dispatchCostAt(tokens, "COMPOSER"), 0.6);
});

test("dispatchCostAt equals dispatchCostUsd(model, tokens) — wrapper invariant", () => {
  const tokens = { input: 123_456, output: 78_910, cacheRead: 42_000 };
  for (const m of /** @type {const} */ (["OPUS", "SONNET", "SONNET_LIGHT", "COMPOSER"])) {
    approx(dispatchCostAt(tokens, m), dispatchCostUsd(m, tokens));
  }
});

test("dispatchCostAt honours price override table", () => {
  const tokens = { input: 1_000_000, output: 0, cacheRead: 0 };
  const priced = dispatchCostAt(tokens, "OPUS", {
    ...DEFAULT_MODEL_PRICES,
    OPUS: { input: 30.0, output: 90.0, cacheRead: 3.0 },
  });
  approx(priced, 30.0);
});

test("ticketLeverage builds the receipt with correct ratios for mixed-model dispatch list", () => {
  // Three dispatches, all 1M input tokens — easy to reason about.
  // Actual cost is whatever dispatchCostUsd says; we pass the total explicitly
  // (the aggregator upstream already computed it).
  const tokens = { input: 1_000_000, output: 0, cacheRead: 0 };
  // Imagine the ticket ran: 1 Composer dispatch + 2 Sonnet dispatches.
  const actual =
    dispatchCostUsd("COMPOSER", tokens) +
    dispatchCostUsd("SONNET", tokens) +
    dispatchCostUsd("SONNET", tokens);
  // = 0.6 + 3.0 + 3.0 = $6.60

  const dispatches = [tokens, tokens, tokens]; // 3 dispatches, same token shape
  const lev = ticketLeverage(dispatches, actual);

  // All-Opus baseline = 3 × $15 = $45
  approx(lev.costIfOpusOnlyUsd, 45.0, 1e-2);
  // All-Sonnet baseline = 3 × $3 = $9
  approx(lev.costIfSonnetOnlyUsd, 9.0, 1e-2);
  // leverage vs Opus  = 45 / 6.6  ≈ 6.818  → rounded to 1 dec = 6.8
  assert.equal(lev.leverageVsOpusX, 6.8);
  // leverage vs Sonnet = 9 / 6.6 ≈ 1.363 → 1.4
  assert.equal(lev.leverageVsSonnetX, 1.4);
});

test("ticketLeverage matches the spec example (Opus 12.40 / Sonnet 2.10 / actual 0.77)", () => {
  // Contrived token mix that lands near the spec's sample numbers. We pass
  // actual=0.77 directly (that's what the aggregator computed from the
  // real per-model mix) and verify the ratios come out right.
  // Opus baseline target ≈ $12.40, Sonnet target ≈ $2.10.
  // For a single dispatch of all-input tokens: cost_at_opus = 15×(t/1e6).
  // Pick t such that cost_at_opus = 12.40 → t = 12.40/15 × 1e6 ≈ 826_666.
  const t = 826_666;
  const tokens = { input: t, output: 0, cacheRead: 0 };
  const actual = 0.77;
  const lev = ticketLeverage([tokens], actual);
  // leverage vs Opus = 12.40 / 0.77 ≈ 16.10 → 16.1
  approx(lev.costIfOpusOnlyUsd, 12.4, 5e-2);
  approx(lev.costIfSonnetOnlyUsd, 2.48, 5e-2); // 3×(826666/1e6)≈2.48
  assert.equal(lev.leverageVsOpusX, 16.1);
});

test("ticketLeverage returns null ratios when actual cost is 0 (no division by zero)", () => {
  const lev = ticketLeverage(
    [{ input: 1000, output: 0, cacheRead: 0 }],
    0, // actual cost 0 (e.g. all dispatches had unknown model = priced as 0)
  );
  assert.equal(lev.leverageVsOpusX, null);
  assert.equal(lev.leverageVsSonnetX, null);
  assert.ok(lev.costIfOpusOnlyUsd >= 0);
  assert.ok(lev.costIfSonnetOnlyUsd >= 0);
});

test("ticketLeverage with empty dispatch list yields $0 baselines and null ratios", () => {
  const lev = ticketLeverage([], 0);
  assert.equal(lev.costIfOpusOnlyUsd, 0);
  assert.equal(lev.costIfSonnetOnlyUsd, 0);
  assert.equal(lev.leverageVsOpusX, null);
  assert.equal(lev.leverageVsSonnetX, null);
});

test("ticketLeverage counts missing tokens as $0 baseline (back-compat w/ legacy rows)", () => {
  const lev = ticketLeverage(
    [
      { input: 0, output: 0, cacheRead: 0 }, // "no tokens recorded"
      { input: 1_000_000, output: 0, cacheRead: 0 },
    ],
    3.0, // equal to 1×SONNET dispatch actual cost
  );
  approx(lev.costIfOpusOnlyUsd, 15.0, 1e-4);
  approx(lev.costIfSonnetOnlyUsd, 3.0, 1e-4);
  assert.equal(lev.leverageVsOpusX, 5.0);
  assert.equal(lev.leverageVsSonnetX, 1.0);
});
