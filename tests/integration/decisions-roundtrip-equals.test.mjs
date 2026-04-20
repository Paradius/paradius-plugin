import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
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
import { reconstruct } from "../../dist/lib/session-reconstruction.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PD = resolve(__dirname, "..", "fixtures", "mock-print-paradius-decisions.mjs");

test("DispatchOutput.decisions, breadcrumb body, and budget subtask decisions stay aligned", async () => {
  const cwd = join(tmpdir(), `paradius-rt-${Date.now()}`);
  const sid = "sess-rt1";
  const sDir = join(cwd, ".cursor-session", sid);
  await mkdir(join(sDir, "logs"), { recursive: true });
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [{ id: "t1", title: "x", status: "pending", decisions: [] }],
    },
  });
  const logger = await createLogger({ sessionId: sid, logDir: join(sDir, "logs") });
  const budget = new Budget(getBudgetPath(cwd, sid), { sessionId: sid });
  const role = resolveRole("implementer");
  const enforcement = resolveEnforcement(role);
  const client = new PrintClient({ cwd, logger, command: "node", args: [MOCK_PD] });
  const out = await runPrintSessionFlow({
    client,
    logger,
    ownedLogger: false,
    budget,
    roleName: "implementer",
    role,
    enforcement,
    promptText: "do subtask",
    sDir,
    startedAt: Date.now(),
    startedAtIso: new Date().toISOString(),
    dispatchId: randomUUID(),
    timeoutMs: 60_000,
    taskAbbrev: "sub",
    cwd,
    sessionId: sid,
    subtaskId: "t1",
  });
  assert.equal(out.ok, true);
  assert.deepEqual(out.decisions, ["choice-A", "choice-B"]);
  const bcPath = out.breadcrumb_path;
  const bcBody = await readFile(bcPath, "utf8");
  assert.match(bcBody, /decision: choice-A/);
  assert.match(bcBody, /decision: choice-B/);
  const raw = JSON.parse(await readFile(getBudgetPath(cwd, sid), "utf8"));
  const t1 = raw.active_plan.subtasks.find((s) => s.id === "t1");
  assert.deepEqual(t1.decisions, ["choice-A", "choice-B"]);
  const summary = await reconstruct(sid, { cwd });
  assert.deepEqual(summary.bySubtask?.t1?.decisions, ["choice-A", "choice-B"]);
  await rm(cwd, { recursive: true });
});
