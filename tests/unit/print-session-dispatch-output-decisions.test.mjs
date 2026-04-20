import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath } from "../../dist/config/budget.mjs";
import { resolveRole } from "../../dist/config/roles/index.mjs";
import { resolveEnforcement } from "../../dist/dispatcher/permissions.mjs";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runPrintSessionFlow } from "../../dist/dispatcher/print-session.mjs";
import { DispatchOutputSchema } from "../../dist/dispatcher/types.mjs";
import { createLogger } from "../../dist/lib/logger.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_DECISIONS = resolve(__dirname, "..", "fixtures", "mock-print-decisions-only.mjs");

function clientFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runPrintSessionFlow — DispatchOutput decisions", () => {
  let cwd;
  let sDir;
  let sessionId;
  let budget;
  let logger;

  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-ps-out-"));
    sessionId = "ps-out-sess";
    sDir = join(cwd, ".cursor-session", sessionId);
    await mkdir(join(sDir, "logs"), { recursive: true });
    budget = new Budget(getBudgetPath(cwd, sessionId), { sessionId });
    await budget.load();
    logger = await createLogger({ sessionId, logDir: join(sDir, "logs") });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("includes decisions in success output and schema parse passes", async () => {
    const role = resolveRole("implementer");
    const enforcement = resolveEnforcement(role);
    const out = await runPrintSessionFlow({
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
    assert.equal(out.ok, true);
    assert.deepEqual(out.decisions, ["Use zod discriminated union", "No retries for MVP"]);
    const parsed = DispatchOutputSchema.parse(out);
    assert.deepEqual(parsed.decisions, out.decisions);
  });
});
