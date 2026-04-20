import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath, writeBudget } from "../../dist/config/budget.mjs";
import { resolveRole } from "../../dist/config/roles/index.mjs";
import { resolveEnforcement } from "../../dist/dispatcher/permissions.mjs";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runPrintSessionFlow } from "../../dist/dispatcher/print-session.mjs";
import { createLogger } from "../../dist/lib/logger.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PLAIN = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

test("when subtaskId does not exist in active_plan, DispatchOutput.ok=false and code=BUDGET_DESYNC", async () => {
  const cwd = join(tmpdir(), `paradius-d2-${Date.now()}`);
  const sid = "sess-d2";
  const sDir = join(cwd, ".cursor-session", sid);
  await mkdir(join(sDir, "logs"), { recursive: true });
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [{ id: "t-existing", title: "x", status: "pending", decisions: [] }],
    },
  });
  const logger = await createLogger({ sessionId: sid, logDir: join(sDir, "logs") });
  const budget = new Budget(getBudgetPath(cwd, sid), { sessionId: sid });
  const role = resolveRole("implementer");
  const enforcement = resolveEnforcement(role);
  const client = new PrintClient({ cwd, logger, command: "node", args: [MOCK_PLAIN] });
  const out = await runPrintSessionFlow({
    client,
    logger,
    ownedLogger: false,
    budget,
    roleName: "implementer",
    role,
    enforcement,
    promptText: "x",
    sDir,
    startedAt: Date.now(),
    startedAtIso: new Date().toISOString(),
    dispatchId: randomUUID(),
    timeoutMs: 60_000,
    taskAbbrev: "t",
    cwd,
    sessionId: sid,
    subtaskId: "t-missing",
    writeBreadcrumbFn: async () => join(sDir, "breadcrumbs", "bc.md"),
  });
  assert.equal(out.ok, false);
  assert.equal(out.error?.code, "BUDGET_DESYNC");
  await rm(cwd, { recursive: true });
});
