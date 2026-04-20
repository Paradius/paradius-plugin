import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ActivePlanSchema, Budget, getBudgetPath } from "../../dist/config/budget.mjs";
import { resolveRole } from "../../dist/config/roles/index.mjs";
import { resolveEnforcement } from "../../dist/dispatcher/permissions.mjs";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runPrintSessionFlow } from "../../dist/dispatcher/print-session.mjs";
import { createLogger } from "../../dist/lib/logger.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_DECISIONS = resolve(__dirname, "..", "fixtures", "mock-print-decisions-only.mjs");
const MOCK_PLAIN = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

function clientFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runPrintSessionFlow — budget updateSubtaskStatus decisions", () => {
  let cwd;
  let sDir;
  let sessionId;
  let budget;
  let logger;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-ps-bud-"));
    sessionId = "ps-bud-sess";
    sDir = join(cwd, ".cursor-session", sessionId);
    await mkdir(join(sDir, "logs"), { recursive: true });
    budget = new Budget(getBudgetPath(cwd, sessionId), { sessionId });
    await budget.load();
    await budget.setActivePlan(
      ActivePlanSchema.parse({
        path: "plan.md",
        planner_dispatch_id: "p0",
        subtasks: [{ id: "1.2", title: "Sub", status: "pending", decisions: [] }],
      }),
    );
    logger = await createLogger({ sessionId, logDir: join(sDir, "logs") });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("passes parsed decisions to updateSubtaskStatus", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const calls = [];
    const orig = budget.updateSubtaskStatus.bind(budget);
    budget.updateSubtaskStatus = async (...args) => {
      calls.push(args);
      return orig(...args);
    };
    await runPrintSessionFlow({
      client: clientFor(MOCK_DECISIONS)({ cwd, logger, env: process.env }),
      logger,
      ownedLogger: false,
      budget,
      roleName: "implementer",
      role,
      enforcement,
      promptText: "task",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId: randomUUID(),
      timeoutMs: 60_000,
      taskAbbrev: "abbrev",
      cwd,
      sessionId,
      subtaskId: "1.2",
      writeBreadcrumbFn: async () => "/tmp/fake-bc.md",
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "1.2");
    assert.equal(calls[0][1], "done");
    assert.equal(calls[0][2], "/tmp/fake-bc.md");
    assert.deepEqual(calls[0][3], ["Use zod discriminated union", "No retries for MVP"]);
  });

  it("passes undefined decisions when output has no decisions block", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const calls = [];
    const orig = budget.updateSubtaskStatus.bind(budget);
    budget.updateSubtaskStatus = async (...args) => {
      calls.push(args);
      return orig(...args);
    };
    await runPrintSessionFlow({
      client: clientFor(MOCK_PLAIN)({ cwd, logger, env: process.env }),
      logger,
      ownedLogger: false,
      budget,
      roleName: "implementer",
      role,
      enforcement,
      promptText: "task",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId: randomUUID(),
      timeoutMs: 60_000,
      taskAbbrev: "abbrev",
      cwd,
      sessionId,
      subtaskId: "1.2",
      writeBreadcrumbFn: async () => "/tmp/fake-bc.md",
    });
    assert.equal(calls[0][3], undefined);
  });

  it("does not call updateSubtaskStatus without subtaskId", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const calls = [];
    const orig = budget.updateSubtaskStatus.bind(budget);
    budget.updateSubtaskStatus = async (...args) => {
      calls.push(args);
      return orig(...args);
    };
    await runPrintSessionFlow({
      client: clientFor(MOCK_DECISIONS)({ cwd, logger, env: process.env }),
      logger,
      ownedLogger: false,
      budget,
      roleName: "implementer",
      role,
      enforcement,
      promptText: "task",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId: randomUUID(),
      timeoutMs: 60_000,
      taskAbbrev: "abbrev",
      cwd,
      sessionId,
      writeBreadcrumbFn: async () => "/tmp/fake-bc.md",
    });
    assert.equal(calls.length, 0);
  });
});
