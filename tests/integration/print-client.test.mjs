import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { createLogger } from "../../dist/lib/logger.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK = resolve(__dirname, "..", "fixtures", "mock-print.mjs");

describe("PrintClient integration (mock)", () => {
  let logDir;
  let client;
  let sharedLogger;
  beforeEach(async () => {
    logDir = await mkdtemp(join(tmpdir(), "paradius-print-test-"));
    sharedLogger = await createLogger({ sessionId: "t", logDir });
    client = new PrintClient({ cwd: logDir, logger: sharedLogger, command: "node", args: [MOCK] });
  });
  afterEach(async () => {
    client.kill();
    await rm(logDir, { recursive: true, force: true });
  });

  it("emits system, user, assistant deltas, result events", async () => {
    const events = [];
    client.on("event", (e) => events.push(e));
    await client.run({ prompt: "hi", model: "mock" });
    const types = events.map((e) => e.type);
    assert.ok(types.includes("system"));
    assert.ok(types.includes("assistant"));
    assert.ok(types.includes("result"));
    const result = events.find((e) => e.type === "result");
    assert.equal(result.subtype, "success");
    assert.equal(result.usage.inputTokens, 100);
  });

  it("rejects when agent exits non-zero", async () => {
    const bad = new PrintClient({
      cwd: logDir,
      logger: sharedLogger,
      command: "node",
      args: ["-e", "process.exit(7)"],
    });
    await assert.rejects(
      () => bad.run({ prompt: "x", model: "m" }),
      (err) => err.name === "PrintRemoteError",
    );
  });

  it("resolves even if tool_call and stream arrive (no result expected kill)", async () => {
    await assert.doesNotReject(() => client.run({ prompt: "hi", model: "mock" }));
  });
});
