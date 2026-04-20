import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { PrintClient } from "../../dist/dispatcher/print-client.mjs";
import { replayPrintRun } from "../../dist/dispatcher/replay.mjs";
import { createLogger } from "../../dist/lib/logger.mjs";

const RESULT_LINE = JSON.stringify({
  type: "result",
  subtype: "success",
  is_error: false,
  session_id: "replay-test",
  usage: {
    inputTokens: 1,
    outputTokens: 2,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  },
});

function makeRecording(prompt, model) {
  const tx = {
    dir: "tx",
    ts: "2026-04-18T12:00:00.000Z",
    kind: "run",
    input: { prompt, model, mode: null },
    argv: ["--print"],
  };
  const rx = { dir: "rx", ts: "2026-04-18T12:00:01.000Z", line: RESULT_LINE };
  return `${JSON.stringify(tx)}\n${JSON.stringify(rx)}\n`;
}

describe("record / replay", () => {
  let logDir;
  let logger;

  beforeEach(async () => {
    logDir = await mkdtemp(join(tmpdir(), "paradius-replay-"));
    logger = await createLogger({ sessionId: "r", logDir });
  });

  afterEach(async () => {
    await rm(logDir, { recursive: true, force: true });
  });

  it("replay emits result event and resolves", async () => {
    const recPath = join(logDir, "rec.jsonl");
    await writeFile(recPath, makeRecording("hello", "m1"), "utf8");
    const prev = process.env.PARADIUS_REPLAY;
    process.env.PARADIUS_REPLAY = recPath;
    try {
      const client = new PrintClient({ cwd: logDir, logger });
      const events = [];
      client.on("event", (e) => events.push(e));
      await client.run({ prompt: "hello", model: "m1" });
      assert.ok(events.some((e) => e.type === "result"));
    } finally {
      if (prev === undefined) process.env.PARADIUS_REPLAY = undefined;
      else process.env.PARADIUS_REPLAY = prev;
    }
  });

  it("replay throws on input mismatch", async () => {
    const recPath = join(logDir, "rec2.jsonl");
    await writeFile(recPath, makeRecording("hello", "m1"), "utf8");
    const prev = process.env.PARADIUS_REPLAY;
    process.env.PARADIUS_REPLAY = recPath;
    try {
      const client = new PrintClient({ cwd: logDir, logger });
      await assert.rejects(
        () => client.run({ prompt: "other", model: "m1" }),
        (e) => {
          return (
            typeof e === "object" &&
            e !== null &&
            "name" in e &&
            e.name === "PrintReplayMismatchError" &&
            String(e.message).includes("no matching tx run")
          );
        },
      );
    } finally {
      if (prev === undefined) process.env.PARADIUS_REPLAY = undefined;
      else process.env.PARADIUS_REPLAY = prev;
    }
  });

  it("replayPrintRun direct API", async () => {
    const recPath = join(logDir, "rec3.jsonl");
    await writeFile(recPath, makeRecording("p", "m"), "utf8");
    const { EventEmitter } = await import("node:events");
    const em = new EventEmitter();
    const evs = [];
    em.on("event", (e) => evs.push(e));
    await replayPrintRun(em, recPath, { prompt: "p", model: "m" });
    assert.ok(evs.some((e) => e.type === "result"));
  });
});
