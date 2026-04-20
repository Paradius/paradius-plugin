import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { replayPrintRun } from "../../dist/dispatcher/replay.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const GOLDEN_DIR = join(ROOT, "tests/fixtures/golden-traces");

describe("golden trace replay", () => {
  const files = readdirSync(GOLDEN_DIR).filter((f) => f.endsWith(".jsonl"));
  for (const f of files) {
    const role = f.replace(/\.jsonl$/, "");
    it(`replays ${role} fixture`, async () => {
      const p = join(GOLDEN_DIR, f);
      const lines = readFileSync(p, "utf8").trim().split("\n").filter(Boolean);
      assert.ok(lines.length >= 2, "golden file needs tx + rx");
      const tx = JSON.parse(lines[0]);
      assert.equal(tx.dir, "tx");
      assert.equal(tx.kind, "run");
      const input = {
        prompt: tx.input.prompt,
        model: tx.input.model,
        mode: tx.input.mode ?? undefined,
      };
      const em = new EventEmitter();
      const evs = [];
      em.on("event", (e) => evs.push(e));
      await replayPrintRun(em, p, input);
      assert.ok(
        evs.some((e) => e.type === "result"),
        "expected result event",
      );
    });
  }
});
