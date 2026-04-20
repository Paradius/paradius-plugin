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
const MOCK_PLAN_DECISIONS = resolve(
  __dirname,
  "..",
  "fixtures",
  "mock-print-plan-and-decisions.mjs",
);
const MOCK_PLAIN = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

function clientFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runPrintSessionFlow — breadcrumb subtaskId + decisions", () => {
  let cwd;
  let sDir;
  let sessionId;
  let budget;
  let logger;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-ps-bc-"));
    sessionId = "ps-bc-sess";
    sDir = join(cwd, ".cursor-session", sessionId);
    await mkdir(join(sDir, "logs"), { recursive: true });
    budget = new Budget(getBudgetPath(cwd, sessionId), { sessionId });
    await budget.load();
    await budget.setActivePlan(
      ActivePlanSchema.parse({
        path: "plan.md",
        planner_dispatch_id: "seed",
        subtasks: [{ id: "setup-deps", title: "deps", status: "pending", decisions: [] }],
      }),
    );
    logger = await createLogger({ sessionId, logDir: join(sDir, "logs") });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("passes subtaskId and decisions to writeBreadcrumb when present in output", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const bcs = [];
    const out = await runPrintSessionFlow({
      client: clientFor(MOCK_DECISIONS)({
        cwd,
        logger,
        env: process.env,
      }),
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
      subtaskId: "setup-deps",
      writeBreadcrumbFn: async (inp) => {
        bcs.push(inp);
        return "/tmp/fake-bc.md";
      },
    });
    assert.equal(out.ok, true);
    assert.equal(bcs.length, 1);
    assert.equal(bcs[0].subtaskId, "setup-deps");
    assert.deepEqual(bcs[0].decisions, ["Use zod discriminated union", "No retries for MVP"]);
  });

  it("does not pass subtaskId when omitted in opts", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const bcs = [];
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
      writeBreadcrumbFn: async (inp) => {
        bcs.push(inp);
        return "/tmp/fake-bc.md";
      },
    });
    assert.equal(bcs[0].subtaskId, undefined);
  });

  it("does not pass decisions when output has no json decisions block", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const bcs = [];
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
      writeBreadcrumbFn: async (inp) => {
        bcs.push(inp);
        return "/tmp/fake-bc.md";
      },
    });
    assert.equal(bcs[0].decisions, undefined);
  });

  it("plan + decisions in one block — plan in DispatchOutput and decisions in breadcrumb", async () => {
    const role = resolveRole("planner");
    const enforcement = resolveEnforcement(role);
    const bcs = [];
    const out = await runPrintSessionFlow({
      client: clientFor(MOCK_PLAN_DECISIONS)({ cwd, logger, env: process.env }),
      logger,
      ownedLogger: false,
      budget,
      roleName: "planner",
      role,
      enforcement,
      promptText: "plan",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId: randomUUID(),
      timeoutMs: 60_000,
      taskAbbrev: "plan",
      cwd,
      sessionId,
      writeBreadcrumbFn: async (inp) => {
        bcs.push(inp);
        return "/tmp/fake-bc.md";
      },
    });
    assert.equal(out.ok, true);
    assert.ok(out.plan);
    assert.equal(out.plan.path, ".cursor-session/ps-bc-sess/plan.md");
    assert.deepEqual(bcs[0].decisions, ["Chose REST over GraphQL"]);
  });
});
