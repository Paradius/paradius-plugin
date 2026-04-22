import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runDispatch } from "../../dist/dispatcher/session.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PRINT = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

async function setupSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-nested-"));
  const assetsDir = cwd;
  await mkdir(join(assetsDir, "agents"), { recursive: true });
  await mkdir(join(assetsDir, "rules", "core"), { recursive: true });
  await writeFile(join(assetsDir, "agents", "implementer.md"), "Impl body", "utf8");
  await writeFile(join(assetsDir, "agents", "planner.md"), "Planner stub", "utf8");
  await writeFile(join(assetsDir, "rules", "core", "a.mdc"), "CORE", "utf8");
  return { cwd, assetsDir };
}

function clientFactoryFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

const NESTED_SESS = "nested-test-sess";

describe("nested dispatch budget parenting", () => {
  let sandbox;

  beforeEach(async () => {
    sandbox = await setupSandbox();
  });

  afterEach(async () => {
    await rm(sandbox.cwd, { recursive: true, force: true });
  });

  it("stores parent_id for child dispatches", async () => {
    const { cwd, assetsDir } = sandbox;
    const baseEnv = { ...process.env, PARADIUS_SESSION_ID: NESTED_SESS };
    Reflect.deleteProperty(baseEnv, "PARADIUS_PARENT_DISPATCH_ID");
    const outCoord = await runDispatch(
      { role: "planner", task: "coord" },
      {
        cwd,
        assetsDir,
        clientFactory: clientFactoryFor(MOCK_PRINT),
        env: baseEnv,
      },
    );
    assert.equal(outCoord.ok, true);
    const raw0 = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget", `${NESTED_SESS}.json`), "utf8"),
    );
    assert.equal(raw0.dispatches.length, 1);
    const coordId = raw0.dispatches[0].id;
    assert.equal(raw0.dispatches[0].parent_id, undefined);

    for (let i = 0; i < 3; i += 1) {
      const out = await runDispatch(
        { role: "implementer", task: `child ${i}` },
        {
          cwd,
          assetsDir,
          clientFactory: clientFactoryFor(MOCK_PRINT),
          env: {
            ...process.env,
            PARADIUS_SESSION_ID: NESTED_SESS,
            PARADIUS_PARENT_DISPATCH_ID: coordId,
          },
        },
      );
      assert.equal(out.ok, true);
    }

    const raw = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget", `${NESTED_SESS}.json`), "utf8"),
    );
    assert.equal(raw.dispatches.length, 4);
    const impl = raw.dispatches.filter((d) => d.role === "implementer");
    assert.equal(impl.length, 3);
    for (const row of impl) {
      assert.equal(row.parent_id, coordId);
    }
  });
});
