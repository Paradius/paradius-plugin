import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath } from "../../dist/config/budget.mjs";
import { resolveRole } from "../../dist/config/roles/index.mjs";
import { resolveEnforcement } from "../../dist/dispatcher/permissions.mjs";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runPrintSessionFlow } from "../../dist/dispatcher/print-session.mjs";
import { createLogger } from "../../dist/lib/logger.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PLAIN = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

function clientFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runPrintSessionFlow — reservation lifecycle (pending cleared on commit/cancel)", () => {
  let cwd;
  let sDir;
  let sessionId;
  let budget;
  let logger;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-ps-reserve-"));
    sessionId = "ps-reserve-sess";
    sDir = join(cwd, ".cursor-session", sessionId);
    await mkdir(join(sDir, "logs"), { recursive: true });
    budget = new Budget(getBudgetPath(cwd, sessionId), { sessionId });
    await budget.load();
    logger = await createLogger({ sessionId, logDir: join(sDir, "logs") });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("successful dispatch: pending is cleared after commit, counters bumped once", async () => {
    const role = resolveRole("explore");
    const enforcement = resolveEnforcement(role);
    const dispatchId = randomUUID();
    const r = await budget.reserve(dispatchId, "explore");
    assert.equal(r.ok, true);

    const raw1 = JSON.parse(await readFile(getBudgetPath(cwd, sessionId), "utf8"));
    assert.equal(raw1.pending.length, 1);
    assert.equal(raw1.pending[0].id, dispatchId);

    await runPrintSessionFlow({
      client: clientFor(MOCK_PLAIN)({ cwd, logger, env: process.env }),
      logger,
      ownedLogger: false,
      budget,
      roleName: "explore",
      role,
      enforcement,
      promptText: "task",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId,
      timeoutMs: 60_000,
      taskAbbrev: "abbrev",
      cwd,
      sessionId,
      writeBreadcrumbFn: async () => "/tmp/fake-bc.md",
    });

    const raw2 = JSON.parse(await readFile(getBudgetPath(cwd, sessionId), "utf8"));
    assert.equal(
      raw2.pending.length,
      0,
      `expected pending to be empty after commit, got ${JSON.stringify(raw2.pending)}`,
    );
    assert.equal(raw2.dispatches_count, 1);
    assert.equal(raw2.per_role_counts.explore, 1);
    assert.equal(raw2.dispatches.length, 1);
  });

  it("timeout path: pending is cleared via cancel, dispatches_count NOT bumped", async () => {
    const role = resolveRole("explore");
    const enforcement = resolveEnforcement(role);
    const dispatchId = randomUUID();
    const r = await budget.reserve(dispatchId, "explore");
    assert.equal(r.ok, true);

    await runPrintSessionFlow({
      client: clientFor(MOCK_PLAIN)({ cwd, logger, env: process.env }),
      logger,
      ownedLogger: false,
      budget,
      roleName: "explore",
      role,
      enforcement,
      promptText: "task",
      sDir,
      startedAt: Date.now(),
      startedAtIso: new Date().toISOString(),
      dispatchId,
      timeoutMs: 1,
      taskAbbrev: "abbrev",
      cwd,
      sessionId,
      writeBreadcrumbFn: async () => "/tmp/fake-bc.md",
    });

    const raw = JSON.parse(await readFile(getBudgetPath(cwd, sessionId), "utf8"));
    assert.equal(
      raw.pending.length,
      0,
      `expected pending cleared by cancel on timeout, got ${JSON.stringify(raw.pending)}`,
    );
    assert.equal(raw.dispatches_count, 0, "timeout path should not bump dispatches_count");
  });
});
