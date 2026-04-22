import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runDispatch } from "../../dist/dispatcher/session.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_5 = resolve(__dirname, "..", "fixtures", "mock-print-5-tools.mjs");

const HB_SESSION = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

async function setupSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-hb-"));
  const assetsDir = cwd;
  await mkdir(join(assetsDir, "agents"), { recursive: true });
  await mkdir(join(assetsDir, "rules", "core"), { recursive: true });
  await writeFile(join(assetsDir, "agents", "implementer.md"), "Impl body", "utf8");
  await writeFile(join(assetsDir, "rules", "core", "a.mdc"), "CORE", "utf8");
  return { cwd, assetsDir };
}

function clientFactoryFor(mockPath) {
  return (opts) => new PrintClient({ ...opts, command: "node", args: [mockPath] });
}

describe("dispatch heartbeat file", () => {
  let sandbox;
  const prevSid = process.env.PARADIUS_SESSION_ID;

  beforeEach(async () => {
    sandbox = await setupSandbox();
    process.env.PARADIUS_SESSION_ID = HB_SESSION;
  });

  afterEach(async () => {
    if (prevSid === undefined) {
      Reflect.deleteProperty(process.env, "PARADIUS_SESSION_ID");
    } else {
      process.env.PARADIUS_SESSION_ID = prevSid;
    }
    await rm(sandbox.cwd, { recursive: true, force: true });
  });

  it("writes heartbeat.json with expected shape after NDJSON tool stream", async () => {
    const out = await runDispatch(
      { role: "implementer", task: "heartbeat test" },
      {
        cwd: sandbox.cwd,
        assetsDir: sandbox.assetsDir,
        clientFactory: clientFactoryFor(MOCK_5),
      },
    );
    assert.equal(out.ok, true);

    const dispatchesDir = join(sandbox.cwd, ".cursor-session", HB_SESSION, "dispatches");
    const entries = await readdir(dispatchesDir);
    assert.equal(entries.length, 1, "one dispatch subdirectory");
    const hbPath = join(dispatchesDir, entries[0], "heartbeat.json");
    const raw = await readFile(hbPath, "utf8");
    const hb = JSON.parse(raw);

    assert.equal(typeof hb.dispatch_id, "string");
    assert.ok(hb.dispatch_id.length > 0);
    assert.equal(hb.role, "implementer");
    assert.equal(typeof hb.elapsed_ms, "number");
    assert.ok(hb.elapsed_ms >= 0);
    assert.equal(typeof hb.tool_calls_so_far, "number");
    assert.ok(hb.tool_calls_so_far >= 5);
    assert.ok(hb.last_tool === null || typeof hb.last_tool === "string");
    assert.equal(typeof hb.last_snippet, "string");
    assert.ok(hb.last_snippet.length <= 200);
    assert.equal(typeof hb.updated_at, "string");
    assert.ok(Number.isNaN(Date.parse(hb.updated_at)) === false);
  });
});
