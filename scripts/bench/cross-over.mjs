#!/usr/bin/env node
// @ts-check
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dispatchCostAt, ticketLeverage } from "../../dist/lib/cost-calc.mjs";
import { modelPricesForCalc, readCostConfig } from "../../dist/lib/cost-config.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("..", import.meta.url)), "..");

const defaultFixturePath = resolve(pluginRoot, "tests/fixtures/bench/tickets.json");

/**
 * @param {unknown} ticket
 * @param {import("../../dist/lib/cost-calc.mjs").DEFAULT_MODEL_PRICES} prices
 */
export function computeTicketRow(ticket, prices) {
  const t =
    /** @type {{ id: string; subtasks: number; dispatches: number; dispatch_tokens: import("../../dist/lib/cost-calc.mjs").LeverageDispatchTokens; planner_tokens: import("../../dist/lib/cost-calc.mjs").LeverageDispatchTokens; main_tokens: import("../../dist/lib/cost-calc.mjs").LeverageDispatchTokens }} */ (
      ticket
    );
  const n = t.dispatches;
  const main = t.main_tokens;
  const planner = t.planner_tokens;
  const ex = t.dispatch_tokens;
  const list = [main, planner];
  for (let i = 0; i < n; i++) list.push(ex);
  let paradiusMixed =
    dispatchCostAt(main, "OPUS", prices) + dispatchCostAt(planner, "SONNET", prices);
  for (let i = 0; i < n; i++) {
    paradiusMixed += dispatchCostAt(ex, "COMPOSER", prices);
  }
  let OPUS_ONLY = 0;
  let SONNET_ONLY = 0;
  let COMPOSER_ONLY = 0;
  for (const d of list) {
    OPUS_ONLY += dispatchCostAt(d, "OPUS", prices);
    SONNET_ONLY += dispatchCostAt(d, "SONNET", prices);
    COMPOSER_ONLY += dispatchCostAt(d, "COMPOSER", prices);
  }
  const lev = ticketLeverage(list, paradiusMixed, prices);
  return {
    id: t.id,
    subtasks: t.subtasks,
    dispatches: n,
    paradiusMixed,
    OPUS_ONLY,
    SONNET_ONLY,
    COMPOSER_ONLY,
    leverageVsOpusX: lev.leverageVsOpusX,
    leverageVsSonnetX: lev.leverageVsSonnetX,
  };
}

/**
 * @param {unknown[]} fixtures
 * @param {import("../../dist/lib/cost-calc.mjs").DEFAULT_MODEL_PRICES} prices
 */
/**
 * Smallest `dispatches` where Paradius mixed beats **premium** single-model
 * baselines (every dispatch priced at Opus, or every dispatch at Sonnet).
 * Composer-only sums the same token list at Composer rates and is usually a
 * loose lower bound (cheaper than mixed) when main/planner tokens are non-zero;
 * it is kept as a column for comparison but not used for the cross-over gate.
 */
export function findCrossOverTicketId(fixtures, prices) {
  const rows = fixtures.map((f) => computeTicketRow(f, prices));
  const sorted = [...rows].sort((a, b) => a.dispatches - b.dispatches);
  const hit = sorted.find((r) => r.paradiusMixed < r.OPUS_ONLY && r.paradiusMixed < r.SONNET_ONLY);
  return hit?.id ?? null;
}

async function main() {
  const fixturePath = process.env.PARADIUS_BENCH_TICKETS?.trim() || defaultFixturePath;
  const configCwd = process.env.PARADIUS_BENCH_CONFIG_CWD?.trim() || pluginRoot;
  const raw = await readFile(fixturePath, "utf8");
  const fixtures = JSON.parse(raw);
  const prices = modelPricesForCalc(await readCostConfig(configCwd));
  const results = [];
  for (const t of fixtures) {
    results.push(computeTicketRow(t, prices));
  }

  const lines = [
    "# Cross-over benchmark",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "Costs in USD. Token shapes come from `tests/fixtures/bench/tickets.json`;",
    "prices from `.paradius-cost-config.json` (or defaults). See `scripts/bench/cross-over.mjs`.",
    "",
    "| ticket | dispatches | paradiusMixed | OPUS_ONLY | SONNET_ONLY | COMPOSER_ONLY | leverage×Opus | leverage×Sonnet |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const r of results) {
    const lo = r.leverageVsOpusX === null ? "–" : String(r.leverageVsOpusX);
    const ls = r.leverageVsSonnetX === null ? "–" : String(r.leverageVsSonnetX);
    lines.push(
      `| ${r.id} | ${r.dispatches} | $${r.paradiusMixed.toFixed(4)} | $${r.OPUS_ONLY.toFixed(4)} | $${r.SONNET_ONLY.toFixed(4)} | $${r.COMPOSER_ONLY.toFixed(4)} | ${lo} | ${ls} |`,
    );
  }
  lines.push("");
  const crossId = findCrossOverTicketId(fixtures, prices);
  lines.push(
    crossId
      ? `**Cross-over at smallest dispatches: ${crossId}** (Paradius mixed beats OPUS-only and Sonnet-only single-model baselines; see COMPOSER_ONLY column for the all-Composer reference).`
      : "**No cross-over** in this fixture set (Paradius mixed is not cheaper than both OPUS-only and Sonnet-only baselines for any row).",
  );
  const out = resolve(pluginRoot, "..", "docs/evidence/cross-over-report.md");
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, `${lines.join("\n")}\n`);
  process.stdout.write(`Wrote ${out}\n`);
}

main().catch((err) => {
  process.stderr.write(`${err.stack ?? err}\n`);
  process.exit(1);
});
