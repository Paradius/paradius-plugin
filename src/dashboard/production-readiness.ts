import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { resolveInstallDir } from "../lib/install-dir.js";
import { type ReadInstallStateResult, readInstallState } from "../lib/install-state.js";
import { type TicketCostRow, ticketCosts } from "../lib/metrics-queries.js";
import type { DateWindow } from "./query-window.js";

export interface ProductionReadinessPayload {
  cross_over: {
    resolved_path: string | null;
    markdown: string | null;
  };
  install_state: ReadInstallStateResult;
  ticket_cost_preview: {
    rows: TicketCostRow[];
    total_rows: number;
    limit: number;
  };
}

/**
 * Bench report lives at repo `docs/evidence/cross-over-report.md` (workspace or parent of cwd).
 */
export async function getProductionReadinessData(
  cwd: string,
  opts: { dateWindow?: DateWindow; ticketLimit?: number } = {},
): Promise<ProductionReadinessPayload> {
  const candidates = [
    join(cwd, "docs", "evidence", "cross-over-report.md"),
    join(cwd, "..", "docs", "evidence", "cross-over-report.md"),
  ];
  let resolved_path: string | null = null;
  let markdown: string | null = null;
  for (const p of candidates) {
    try {
      markdown = await readFile(p, "utf8");
      resolved_path = p;
      break;
    } catch {
      /* try next candidate */
    }
  }

  const install_state = await readInstallState(resolveInstallDir());
  const rawLimit = opts.ticketLimit ?? 20;
  const limit = Math.min(100, Math.max(1, rawLimit));
  const { rows } = await ticketCosts(cwd, { dateWindow: opts.dateWindow });

  return {
    cross_over: { resolved_path, markdown },
    install_state,
    ticket_cost_preview: {
      rows: rows.slice(0, limit),
      total_rows: rows.length,
      limit,
    },
  };
}
