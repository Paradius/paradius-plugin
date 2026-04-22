import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { runDispatch } from "../../dist/dispatcher/session.mjs";
import { installIsolatedParadiusRegistry } from "../helpers/isolated-paradius-home.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_PRINT = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

async function setupSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-unknown-warn-"));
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

describe("runDispatch unknown session warning", () => {
  let sandbox;
  let registry;
  const prevSid = process.env.PARADIUS_SESSION_ID;

  beforeEach(async () => {
    registry = await installIsolatedParadiusRegistry();
    sandbox = await setupSandbox();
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

  it("writes stderr warning when session id resolves to unknown", async () => {
    const chunks = [];
    const origWrite = process.stderr.write.bind(process.stderr);
    process.stderr.write = (chunk, encoding, cb) => {
      chunks.push(String(chunk));
      return origWrite(chunk, encoding, cb);
    };
    try {
      const env = { ...process.env };
      Reflect.deleteProperty(env, "PARADIUS_SESSION_ID");

      const out = await runDispatch(
        { role: "implementer", task: "hi" },
        {
          cwd: sandbox.cwd,
          assetsDir: sandbox.assetsDir,
          clientFactory: clientFactoryFor(MOCK_PRINT),
          env,
        },
      );
      assert.equal(out.ok, true);
    } finally {
      process.stderr.write = origWrite;
    }
    const joined = chunks.join("");
    assert.match(
      joined,
      /\[paradius\] WARNING: dispatch running under unknown session \(registry TTL expired or missing\)/,
    );
  });
});
