import { QueryWindowSchema, parseQueryWindow } from "../dashboard/query-window.js";
import { ticketCosts } from "../lib/metrics-queries.js";

function printUsage(): void {
  process.stdout.write("usage: paradius cost-report [--from <iso>] [--to <iso>]\n");
}

export async function costReportMain(argv: string[]): Promise<number> {
  let i = 0;
  let fromArg: string | undefined;
  let toArg: string | undefined;
  while (i < argv.length) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      printUsage();
      return 0;
    }
    if (a === "--from") {
      const v = argv[i + 1];
      if (v == null || v.startsWith("--")) {
        process.stderr.write("paradius cost-report: --from requires a value\n");
        return 1;
      }
      fromArg = v;
      i += 2;
      continue;
    }
    if (a === "--to") {
      const v = argv[i + 1];
      if (v == null || v.startsWith("--")) {
        process.stderr.write("paradius cost-report: --to requires a value\n");
        return 1;
      }
      toArg = v;
      i += 2;
      continue;
    }
    process.stderr.write(`paradius cost-report: unknown argument ${a}\n`);
    printUsage();
    return 1;
  }

  const z = QueryWindowSchema.safeParse({
    from: fromArg,
    to: toArg,
  });
  if (!z.success) {
    process.stderr.write(`paradius cost-report: ${z.error.message}\n`);
    return 1;
  }
  let dw: ReturnType<typeof parseQueryWindow>;
  try {
    dw = parseQueryWindow({ from: z.data.from, to: z.data.to });
  } catch (e) {
    process.stderr.write(`paradius cost-report: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }

  const { rows, totals } = await ticketCosts(process.cwd(), { dateWindow: dw });
  for (const r of rows) {
    process.stdout.write(
      `${r.session_id}\t${r.estimated_manual_cost_usd}\t${r.actual_paradius_cost_usd}\t${r.savings_per_ticket_usd}\n`,
    );
    process.stdout.write(formatLeverageReceipt(r));
  }
  if (rows.length > 1) {
    process.stdout.write(
      `\nTOTALS  ${totals.estimated_manual_cost_usd}\t${totals.actual_paradius_cost_usd}\t${totals.savings_per_ticket_usd}\n`,
    );
    process.stdout.write(
      formatLeverageReceipt({
        actual_paradius_cost_usd: totals.actual_paradius_cost_usd,
        cost_if_opus_only_usd: totals.cost_if_opus_only_usd,
        cost_if_sonnet_only_usd: totals.cost_if_sonnet_only_usd,
        leverage_vs_opus_x: totals.leverage_vs_opus_x,
        leverage_vs_sonnet_x: totals.leverage_vs_sonnet_x,
      }),
    );
  }
  return 0;
}

function fmtLeverage(x: number | null): string {
  return x == null ? "–" : `${x.toFixed(1)}×`;
}

/**
 * Render a per-ticket "leverage receipt" block. Indented so the block is
 * visually distinct from the TSV rows and easy to grep.
 */
export function formatLeverageReceipt(r: {
  actual_paradius_cost_usd: number;
  cost_if_opus_only_usd: number;
  cost_if_sonnet_only_usd: number;
  leverage_vs_opus_x: number | null;
  leverage_vs_sonnet_x: number | null;
}): string {
  return [
    "  Leverage receipt:",
    `    Paradius total:     $${r.actual_paradius_cost_usd.toFixed(2)}`,
    `    If Opus-only:      $${r.cost_if_opus_only_usd.toFixed(2)}`,
    `    If Sonnet-only:    $${r.cost_if_sonnet_only_usd.toFixed(2)}`,
    `    Leverage vs Opus:   ${fmtLeverage(r.leverage_vs_opus_x)}`,
    `    Leverage vs Sonnet: ${fmtLeverage(r.leverage_vs_sonnet_x)}`,
    "",
  ].join("\n");
}
