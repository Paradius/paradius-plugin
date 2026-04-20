#!/usr/bin/env node
/**
 * Child process: emits PARADIUS_CHECKPOINT=<name> lines, then SIGKILL when name matches argv[3].
 * Exercises writeBudget → writeBreadcrumb → Budget.updateSubtaskStatus.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Budget, getBudgetPath, writeBudget } from "../../../dist/config/budget.mjs";
import { writeBreadcrumb } from "../../../dist/lib/breadcrumb.mjs";

const SID = "sess-chaos";

function mark(targetCp, name) {
  process.stdout.write(`PARADIUS_CHECKPOINT=${name}\n`);
  if (name === targetCp) {
    process.kill(process.pid, "SIGKILL");
  }
}

function iso() {
  return new Date().toISOString();
}

const cwd = process.argv[2];
const targetCp = process.argv[3];
if (!cwd || !targetCp) {
  process.stderr.write("usage: chaos-lifecycle-child.mjs <cwd> <checkpoint>\n");
  process.exit(2);
}

mark(targetCp, "before-lock");

await mkdir(join(cwd, ".cursor-session", SID), { recursive: true });

await writeBudget(cwd, SID, {
  session_id: SID,
  dispatches: [
    {
      id: "d1",
      role: "implementer",
      tier: "executor",
      model: "SONNET",
      tokens_in: 1,
      tokens_out: 1,
      cache_read: 0,
      started_at: iso(),
      ended_at: iso(),
      status: "fail",
    },
  ],
  active_plan: {
    path: "plan.md",
    planner_dispatch_id: "pd1",
    subtasks: [{ id: "t1", title: "one", status: "pending", decisions: [] }],
  },
});

mark(targetCp, "after-lock");
mark(targetCp, "after-writeBudgetTmp");
mark(targetCp, "after-renameBudget");

const sessionDir = join(cwd, ".cursor-session", SID);
await mkdir(join(sessionDir, "breadcrumbs"), { recursive: true });

mark(targetCp, "before-breadcrumb");

await writeBreadcrumb({
  sessionDir,
  role: "implementer",
  taskAbbrev: "t",
  acpSessionId: "acp",
  model: "SONNET",
  modeId: "m",
  durationMs: 1,
  usage: { input: 1, output: 1, cacheRead: 0 },
  toolCalls: 0,
  stopReason: "stop",
});

mark(targetCp, "after-breadcrumb");

const b = new Budget(getBudgetPath(cwd, SID), { sessionId: SID });
await b.load();

mark(targetCp, "before-updateSubtaskStatus");

await b.updateSubtaskStatus("t1", "in_flight", undefined, []);

mark(targetCp, "mid-updateSubtaskStatus");

await b.updateSubtaskStatus("t1", "done", "bc.md", ["decision-a"]);

mark(targetCp, "after-updateSubtaskStatus");

mark(targetCp, "before-emitFinal");
