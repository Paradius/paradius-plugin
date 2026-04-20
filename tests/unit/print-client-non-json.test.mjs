import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PrintClient, PrintRemoteError } from "../../dist/dispatcher/print-client.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK = resolve(__dirname, "..", "fixtures", "mock-print.mjs");
const MIXED = resolve(__dirname, "..", "fixtures", "mock-print-mixed-tail.mjs");
const NOJSON = resolve(__dirname, "..", "fixtures", "mock-print-no-json.mjs");

function makeLogger() {
  const errors = [];
  return {
    errors,
    logger: {
      info: () => {},
      debug: () => {},
      error: (ev, data) => {
        errors.push({ ev, data });
      },
      child: () => makeLogger().logger,
      close: async () => {},
    },
  };
}

describe("PrintClient non-JSON stdout handling", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "paradius-print-nj-"));
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("pure JSONL success: no non-json-stdout error entry", async () => {
    const { errors, logger } = makeLogger();
    const client = new PrintClient({ cwd, logger, command: "node", args: [MOCK] });
    await client.run({ prompt: "hi", model: "mock" });
    assert.ok(!errors.some((e) => e.ev === "non-json-stdout"));
  });

  it("mixed tail: resolves; logger gets non-json-stdout", async () => {
    const { errors, logger } = makeLogger();
    const client = new PrintClient({ cwd, logger, command: "node", args: [MIXED] });
    await client.run({ prompt: "hi", model: "m" });
    const hit = errors.find((e) => e.ev === "non-json-stdout");
    assert.ok(hit);
    assert.equal(hit.data.tail_first_line, "oops markdown line");
  });

  it("pure markdown exit 0: rejects PrintRemoteError with tail", async () => {
    const { logger } = makeLogger();
    const client = new PrintClient({ cwd, logger, command: "node", args: [NOJSON] });
    await assert.rejects(
      () => client.run({ prompt: "x", model: "m" }),
      (err) =>
        err instanceof PrintRemoteError &&
        Array.isArray(err.nonJsonTail) &&
        err.nonJsonTail.some((l) => l.includes("pure markdown")),
    );
  });

  it("non-zero exit with tail: error includes tail", async () => {
    const { logger } = makeLogger();
    const client = new PrintClient({
      cwd,
      logger,
      command: "node",
      args: ["-e", "console.log('bad'); process.exit(2)"],
    });
    await assert.rejects(
      () => client.run({ prompt: "x", model: "m" }),
      (err) =>
        err instanceof PrintRemoteError &&
        err.nonJsonTail?.length === 1 &&
        err.nonJsonTail[0].includes("bad"),
    );
  });

  it("PARADIUS_STRICT_JSON=true rejects when result + non-JSON lines", async () => {
    const prev = process.env.PARADIUS_STRICT_JSON;
    process.env.PARADIUS_STRICT_JSON = "true";
    try {
      const { logger } = makeLogger();
      const client = new PrintClient({ cwd, logger, command: "node", args: [MIXED] });
      await assert.rejects(
        () => client.run({ prompt: "hi", model: "m" }),
        (err) => err instanceof PrintRemoteError && String(err.message).includes("strict-json"),
      );
    } finally {
      if (prev === undefined) Reflect.deleteProperty(process.env, "PARADIUS_STRICT_JSON");
      else process.env.PARADIUS_STRICT_JSON = prev;
    }
  });

  it("tail bounded to 50 lines", async () => {
    const { errors, logger } = makeLogger();
    const resultLine = JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      session_id: "sid-x",
      usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
    });
    const client = new PrintClient({
      cwd,
      logger,
      command: "node",
      args: [
        "-e",
        `for (let i = 0; i < 80; i++) console.log("noise " + i);
         console.log(${JSON.stringify(resultLine)});
         process.exit(0);`,
      ],
    });
    await client.run({ prompt: "x", model: "m" });
    const hit = errors.find((e) => e.ev === "non-json-stdout");
    assert.ok(hit);
    assert.equal(hit.data.tail_count, 50);
  });

  it("truncates a long non-JSON line to 2048 bytes", async () => {
    const { logger } = makeLogger();
    const long = "x".repeat(6000);
    const client = new PrintClient({
      cwd,
      logger,
      command: "node",
      args: ["-e", `console.log(${JSON.stringify(long)}); process.exit(0);`],
    });
    await assert.rejects(
      () => client.run({ prompt: "x", model: "m" }),
      (err) =>
        err instanceof PrintRemoteError &&
        err.nonJsonTail?.length === 1 &&
        Buffer.byteLength(err.nonJsonTail[0], "utf8") <= 2048,
    );
  });
});
