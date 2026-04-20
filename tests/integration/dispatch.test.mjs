import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Budget } from "../../dist/config/budget.mjs";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runDispatch } from "../../dist/dispatcher/session.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PRINT = resolve(__dirname, "..", "fixtures", "mock-print.mjs");
const MOCK_PRINT_EDIT = resolve(__dirname, "..", "fixtures", "mock-print-edit.mjs");

async function setupSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-dispatch-"));
  const assetsDir = join(cwd, "assets");
  await mkdir(join(assetsDir, "agents"), { recursive: true });
  await mkdir(join(assetsDir, "rules", "core"), { recursive: true });
  await writeFile(join(assetsDir, "agents", "implementer.md"), "Impl body", "utf8");
  await writeFile(join(assetsDir, "agents", "explore.md"), "Explore body", "utf8");
  await writeFile(join(assetsDir, "rules", "core", "a.mdc"), "CORE", "utf8");
  return { cwd, assetsDir };
}

function clientFactoryFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runDispatch", () => {
  let sandbox;

  beforeEach(async () => {
    sandbox = await setupSandbox();
  });

  afterEach(async () => {
    await rm(sandbox.cwd, { recursive: true, force: true });
  });

  it("happy path (implementer + mock-print)", async () => {
    const { cwd, assetsDir } = sandbox;
    const out = await runDispatch(
      { role: "implementer", task: "hi" },
      { cwd, assetsDir, clientFactory: clientFactoryFor(MOCK_PRINT) },
    );
    assert.equal(out.ok, true);
    assert.ok(out.result.includes("Mock response."));
    assert.ok(out.breadcrumb_path.length > 0);
  });

  it("readonly edit triggers cancel (explore + mock-print-edit)", async () => {
    const { cwd, assetsDir } = sandbox;
    const out = await runDispatch(
      { role: "explore", task: "x" },
      { cwd, assetsDir, clientFactory: clientFactoryFor(MOCK_PRINT_EDIT) },
    );
    assert.equal(out.ok, false);
    assert.equal(out.error.code, "CANCELLED");
    assert.match(out.error.message, /readonly/);
  });

  it("budget cap", async () => {
    const { cwd, assetsDir } = sandbox;
    const stateFile = join(cwd, ".cursor-session", "budget", "s.json");
    await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
    const budget = new Budget(stateFile, { sessionId: "s", caps: { max_dispatches_session: 1 } });
    await budget.load();
    await budget.increment("implementer", { input: 0, output: 0, cacheRead: 0 });
    const out = await runDispatch(
      { role: "implementer", task: "x" },
      { cwd, assetsDir, budget, clientFactory: clientFactoryFor(MOCK_PRINT) },
    );
    assert.equal(out.ok, false);
    assert.equal(out.error.code, "BUDGET_EXCEEDED");
  });

  it("invalid role", async () => {
    const { cwd, assetsDir } = sandbox;
    const out = await runDispatch({ role: "notexist", task: "x" }, { cwd, assetsDir });
    assert.equal(out.ok, false);
    assert.equal(out.error.code, "INVALID_ROLE");
  });

  it("missing required task yields INVALID_ARGUMENT", async () => {
    const { cwd, assetsDir } = sandbox;
    const out = await runDispatch({ role: "implementer" }, { cwd, assetsDir });
    assert.equal(out.ok, false);
    assert.equal(out.error.code, "INVALID_ARGUMENT");
  });

  it("timeout", async () => {
    const { cwd, assetsDir } = sandbox;
    const out = await runDispatch(
      { role: "implementer", task: "x", timeout_ms: 250 },
      { cwd, assetsDir, clientFactory: clientFactoryFor(MOCK_PRINT_EDIT) },
    );
    assert.equal(out.ok, false);
    assert.equal(out.error.code, "TIMEOUT");
  });
});
