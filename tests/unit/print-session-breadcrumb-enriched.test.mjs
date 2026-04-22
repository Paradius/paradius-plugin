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
const MOCK_ENRICHED = resolve(__dirname, "..", "fixtures", "mock-print-enriched.mjs");
const TASK_FULL = "P5_ENRICHED_BREADCRUMB_FULL_TASK_STRING";

function clientFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runPrintSessionFlow — enriched breadcrumb fields", () => {
  let cwd;
  let sDir;
  let sessionId;
  let budget;
  let logger;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-ps-bcen-"));
    sessionId = "ps-bcen-sess";
    sDir = join(cwd, ".cursor-session", sessionId);
    await mkdir(join(sDir, "logs"), { recursive: true });
    budget = new Budget(getBudgetPath(cwd, sessionId), { sessionId });
    await budget.load();
    await budget.setActivePlan(
      ActivePlanSchema.parse({
        path: "plan.md",
        planner_dispatch_id: "seed",
        subtasks: [],
      }),
    );
    logger = await createLogger({ sessionId, logDir: join(sDir, "logs") });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("passes taskFull, outcome, and parsed sections to writeBreadcrumb", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const bcs = [];
    const out = await runPrintSessionFlow({
      client: clientFor(MOCK_ENRICHED)({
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
      promptText: "x",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId: randomUUID(),
      timeoutMs: 60_000,
      taskAbbrev: "abbrev enr",
      taskFull: TASK_FULL,
      cwd,
      sessionId,
      writeBreadcrumbFn: async (inp) => {
        bcs.push(inp);
        return "/tmp/fake-bc.md";
      },
    });
    assert.equal(out.ok, true);
    assert.equal(bcs.length, 1);
    const bc = bcs[0];
    assert.equal(bc.taskFull, TASK_FULL);
    assert.equal(bc.outcome, "ok");
    assert.deepEqual(bc.findings, ["alpha", "beta"]);
    assert.deepEqual(bc.filesModified, ["src/a.ts", "src/b.ts"]);
    assert.equal(bc.testStatus, "pnpm test: pass");
    assert.deepEqual(bc.followUps, ["ship it"]);
  });
});
