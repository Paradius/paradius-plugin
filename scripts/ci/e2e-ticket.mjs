#!/usr/bin/env node
// @ts-check
/** Local e2e: seeds a minimal workspace, runs ticketCosts, prints PR-style markdown. */
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeBudget } from "../../dist/config/budget.mjs";
import { ticketCosts } from "../../dist/lib/metrics-queries.mjs";

async function main() {
  const cwd = join(tmpdir(), `pdx-e2e-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });

  const iso = new Date().toISOString();
  await writeBudget(cwd, "canonical-e2e", {
    session_id: "canonical-e2e",
    started_at: iso,
    dispatches: [
      {
        id: "d1",
        role: "planner",
        tier: "coordinator",
        model: "SONNET",
        tokens_in: 1000,
        tokens_out: 2000,
        cache_read: 0,
        started_at: iso,
        ended_at: iso,
        status: "ok",
      },
      {
        id: "d2",
        role: "implementer",
        tier: "executor",
        model: "COMPOSER",
        tokens_in: 5000,
        tokens_out: 8000,
        cache_read: 0,
        started_at: iso,
        ended_at: iso,
        status: "ok",
      },
    ],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "pd1",
      subtasks: Array.from({ length: 5 }, (_, i) => ({
        id: `t${i}`,
        title: `subtask ${i}`,
        status: "done",
        decisions: [],
      })),
    },
  });

  const { rows } = await ticketCosts(cwd);
  const row = rows[0];
  const fmtX = (v) => (v == null ? "–" : `${v.toFixed(1)}×`);
  process.stdout.write(
    [
      "## Paradius e2e ticket summary",
      "",
      `- session: \`${row?.session_id ?? "n/a"}\``,
      `- subtasks: ${row?.subtasks_count ?? 0}`,
      `- estimated manual cost: $${row?.estimated_manual_cost_usd ?? 0}`,
      `- paradius cost: $${row?.actual_paradius_cost_usd ?? 0}`,
      `- savings: $${row?.savings_per_ticket_usd ?? 0}`,
      "",
      "### Leverage receipt",
      "",
      "```",
      `Paradius total:     $${(row?.actual_paradius_cost_usd ?? 0).toFixed(2)}`,
      `If Opus-only:      $${(row?.cost_if_opus_only_usd ?? 0).toFixed(2)}`,
      `If Sonnet-only:    $${(row?.cost_if_sonnet_only_usd ?? 0).toFixed(2)}`,
      `Leverage vs Opus:   ${fmtX(row?.leverage_vs_opus_x ?? null)}`,
      `Leverage vs Sonnet: ${fmtX(row?.leverage_vs_sonnet_x ?? null)}`,
      "```",
      "",
    ].join("\n"),
  );

  await rm(cwd, { recursive: true, force: true });
}

main().catch((err) => {
  process.stderr.write(`${err.stack ?? err}\n`);
  process.exit(1);
});
