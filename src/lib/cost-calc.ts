export type ModelKey = "SONNET" | "COMPOSER" | "SONNET_LIGHT" | "OPUS";

/**
 * Prices in USD per 1M tokens as of 2026-04.
 */
export const DEFAULT_MODEL_PRICES: Record<
  ModelKey,
  { input: number; output: number; cacheRead: number }
> = {
  OPUS: { input: 15.0, output: 75.0, cacheRead: 1.5 },
  SONNET: { input: 3.0, output: 15.0, cacheRead: 0.3 },
  SONNET_LIGHT: { input: 3.0, output: 15.0, cacheRead: 0.3 },
  COMPOSER: { input: 0.6, output: 3.0, cacheRead: 0.06 },
};

export function dispatchCostUsd(
  model: ModelKey,
  tokens: { input: number; output: number; cacheRead: number },
  prices: typeof DEFAULT_MODEL_PRICES = DEFAULT_MODEL_PRICES,
): number {
  const p = prices[model];
  if (!p) return 0;
  return (
    (tokens.input * p.input + tokens.output * p.output + tokens.cacheRead * p.cacheRead) / 1_000_000
  );
}

export interface TicketSavingsInput {
  subtasksCount: number;
  dispatchCostsUsd: number;
  humanHoursPerSubtask: number;
  humanRateUsdPerHour: number;
}

export interface TicketSavingsOutput {
  estimated_manual_cost_usd: number;
  actual_paradius_cost_usd: number;
  savings_per_ticket_usd: number;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export function ticketSavings(i: TicketSavingsInput): TicketSavingsOutput {
  const estimated = i.subtasksCount * i.humanHoursPerSubtask * i.humanRateUsdPerHour;
  return {
    estimated_manual_cost_usd: round(estimated),
    actual_paradius_cost_usd: round(i.dispatchCostsUsd),
    savings_per_ticket_usd: round(estimated - i.dispatchCostsUsd),
  };
}

/**
 * Price a single dispatch's (input, output, cacheRead) token usage AS IF it had
 * run on `targetModelKey`. Used to build "what if we had done this whole ticket
 * with Opus-only / Sonnet-only" baselines for the model-asymmetry leverage
 * receipt (Dashboard P1). Same token shape as {@link dispatchCostUsd}; no new
 * token fields are introduced.
 */
export function dispatchCostAt(
  tokens: { input: number; output: number; cacheRead: number },
  targetModelKey: ModelKey,
  prices: typeof DEFAULT_MODEL_PRICES = DEFAULT_MODEL_PRICES,
): number {
  return dispatchCostUsd(targetModelKey, tokens, prices);
}

export interface LeverageDispatchTokens {
  input: number;
  output: number;
  cacheRead: number;
}

export interface TicketLeverageOutput {
  costIfOpusOnlyUsd: number;
  costIfSonnetOnlyUsd: number;
  /**
   * Ratio cost_if_opus_only_usd / actual_paradius_cost_usd. Returns `null`
   * when `actualParadiusCostUsd` is 0 (avoid division by zero); consumers
   * should render `null` as "–".
   */
  leverageVsOpusX: number | null;
  leverageVsSonnetX: number | null;
}

/**
 * Compute the model-asymmetry leverage baselines for a ticket: sum every
 * dispatch's `(tokens_in, tokens_out, cache_read)` at Opus rates and at
 * Sonnet rates, and express them as a ratio vs the actual paradius cost.
 *
 * Dispatches without tokens are counted as $0 (same behavior as the actual
 * cost aggregator).
 */
export function ticketLeverage(
  dispatches: ReadonlyArray<LeverageDispatchTokens>,
  actualParadiusCostUsd: number,
  prices: typeof DEFAULT_MODEL_PRICES = DEFAULT_MODEL_PRICES,
): TicketLeverageOutput {
  let costOpus = 0;
  let costSonnet = 0;
  for (const d of dispatches) {
    costOpus += dispatchCostAt(d, "OPUS", prices);
    costSonnet += dispatchCostAt(d, "SONNET", prices);
  }
  const leverageVsOpusX =
    actualParadiusCostUsd > 0 ? Math.round((costOpus / actualParadiusCostUsd) * 10) / 10 : null;
  const leverageVsSonnetX =
    actualParadiusCostUsd > 0 ? Math.round((costSonnet / actualParadiusCostUsd) * 10) / 10 : null;
  return {
    costIfOpusOnlyUsd: round(costOpus),
    costIfSonnetOnlyUsd: round(costSonnet),
    leverageVsOpusX,
    leverageVsSonnetX,
  };
}

/** Map budget / log model strings to pricing keys. */
export function inferModelKey(raw: string | undefined): ModelKey {
  if (!raw) return "SONNET";
  const u = raw.toUpperCase();
  if (u.includes("OPUS")) return "OPUS";
  if (u.includes("COMPOSER")) return "COMPOSER";
  if (u.includes("LIGHT") || u.includes("HAIKU")) return "SONNET_LIGHT";
  if (u.includes("SONNET")) return "SONNET";
  return "SONNET";
}
