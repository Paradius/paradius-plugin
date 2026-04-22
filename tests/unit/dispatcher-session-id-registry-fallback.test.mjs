import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runDispatch } from "../../dist/dispatcher/session.mjs";
import { writeActiveSession } from "../../dist/lib/active-session-registry.mjs";
import { installIsolatedParadiusRegistry } from "../helpers/isolated-paradius-home.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PRINT = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

const REGISTRY_SID = "11112222-3333-4444-8555-666677778888";

async function setupSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-disp-reg-"));
  const assetsDir = cwd;
  await mkdir(join(assetsDir, "agents"), { recursive: true });
  await mkdir(join(assetsDir, "rules", "core"), { recursive: true });
  await writeFile(join(assetsDir, "agents", "planner.md"), "Planner stub", "utf8");
  await writeFile(join(assetsDir, "rules", "core", "a.mdc"), "CORE", "utf8");
  return { cwd, assetsDir };
}

function clientFactoryFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("runDispatch falls back to active-session registry when env lacks PARADIUS_SESSION_ID", () => {
  let sandbox;
  let registry;
  const prevSid = process.env.PARADIUS_SESSION_ID;

  beforeEach(async () => {
    registry = await installIsolatedParadiusRegistry();
    sandbox = await setupSandbox();
    await writeActiveSession(
      {
        session_id: REGISTRY_SID,
        workspace_cwd: sandbox.cwd,
        activated_at: Date.now(),
        pid: process.pid,
      },
      sandbox.cwd,
    );
  });

  afterEach(async () => {
    await registry.restore();
    if (prevSid === undefined) {
      Reflect.deleteProperty(process.env, "PARADIUS_SESSION_ID");
    } else {
      process.env.PARADIUS_SESSION_ID = prevSid;
    }
    await rm(sandbox.cwd, { recursive: true, force: true });
  });

  it("writes budget to the registry's session id, not 'unknown.json', when env is empty", async () => {
    const env = { ...process.env };
    Reflect.deleteProperty(env, "PARADIUS_SESSION_ID");
    env.PARADIUS_ACTIVE_SESSION_ROOT = registry.root;

    const out = await runDispatch(
      { role: "planner", task: "verify session id resolves from registry" },
      {
        cwd: sandbox.cwd,
        assetsDir: sandbox.assetsDir,
        clientFactory: clientFactoryFor(MOCK_PRINT),
        env,
      },
    );

    assert.equal(out.ok, true, `dispatch should succeed: ${JSON.stringify(out)}`);

    const expectedPath = join(sandbox.cwd, ".cursor-session", "budget", `${REGISTRY_SID}.json`);
    const unknownPath = join(sandbox.cwd, ".cursor-session", "budget", "unknown.json");

    const raw = await readFile(expectedPath, "utf8");
    const budget = JSON.parse(raw);
    assert.equal(
      budget.session_id,
      REGISTRY_SID,
      "budget file must be keyed by the registry session id",
    );
    assert.ok(
      Array.isArray(budget.dispatches) && budget.dispatches.length === 1,
      "one dispatch row should have been written",
    );

    let unknownExists = false;
    try {
      await access(unknownPath);
      unknownExists = true;
    } catch {
      /* expected */
    }
    assert.equal(
      unknownExists,
      false,
      "must not leak to 'unknown.json' when registry resolves a valid id",
    );
  });

  it("still prefers explicit PARADIUS_SESSION_ID when both env and registry are set", async () => {
    const EXPLICIT_SID = "aaaa1111-2222-4333-8444-555566667777";
    const env = {
      ...process.env,
      PARADIUS_SESSION_ID: EXPLICIT_SID,
      PARADIUS_ACTIVE_SESSION_ROOT: registry.root,
    };

    const out = await runDispatch(
      { role: "planner", task: "env wins over registry" },
      {
        cwd: sandbox.cwd,
        assetsDir: sandbox.assetsDir,
        clientFactory: clientFactoryFor(MOCK_PRINT),
        env,
      },
    );

    assert.equal(out.ok, true);
    const expectedPath = join(sandbox.cwd, ".cursor-session", "budget", `${EXPLICIT_SID}.json`);
    const raw = await readFile(expectedPath, "utf8");
    const budget = JSON.parse(raw);
    assert.equal(budget.session_id, EXPLICIT_SID);
  });
});
