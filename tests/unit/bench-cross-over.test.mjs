import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { dispatchCostAt } from "../../dist/lib/cost-calc.mjs";
import { modelPricesForCalc } from "../../dist/lib/cost-config.mjs";
import { findCrossOverTicketId } from "../../scripts/bench/cross-over.mjs";

const pluginRoot = fileURLToPath(new URL("../..", import.meta.url));
const ticketsPath = resolve(pluginRoot, "tests/fixtures/bench/tickets.json");

describe("bench cross-over", () => {
  it("fixtures parse: every row has dispatches >= 1, at least one >= 6", async () => {
    const raw = await readFile(ticketsPath, "utf8");
    const fixtures = JSON.parse(raw);
    assert.ok(Array.isArray(fixtures));
    let ge6 = 0;
    for (const t of fixtures) {
      assert.ok(typeof t.dispatches === "number" && t.dispatches >= 1);
      if (t.dispatches >= 6) ge6 += 1;
    }
    assert.ok(ge6 >= 1);
  });

  it("single-model baseline math matches dispatchCostAt sums to 4 decimals", () => {
    const prices = modelPricesForCalc({
      human_hours_per_subtask: 1.5,
      human_rate_usd_per_hour: 80,
    });
    const a = { input: 1000, output: 500, cacheRead: 0 };
    const b = { input: 2000, output: 1000, cacheRead: 0 };
    const c = { input: 3000, output: 1500, cacheRead: 0 };
    const list = [a, b, c];
    let opus = 0;
    let sonnet = 0;
    let comp = 0;
    for (const d of list) {
      opus += dispatchCostAt(d, "OPUS", prices);
      sonnet += dispatchCostAt(d, "SONNET", prices);
      comp += dispatchCostAt(d, "COMPOSER", prices);
    }
    assert.equal(Number(opus.toFixed(4)), opus);
    assert.equal(Number(sonnet.toFixed(4)), sonnet);
    assert.equal(Number(comp.toFixed(4)), comp);
  });

  it("report contains baseline headers when bench runs", async () => {
    const { spawn } = await import("node:child_process");
    const out = await new Promise((res, rej) => {
      const p = spawn("node", [resolve(pluginRoot, "scripts/bench/cross-over.mjs")], {
        cwd: pluginRoot,
        env: { ...process.env },
      });
      let s = "";
      p.stdout.on("data", (d) => {
        s += String(d);
      });
      p.stderr.on("data", (d) => {
        s += String(d);
      });
      p.on("exit", (c) => (c === 0 ? res(s) : rej(new Error(`exit ${String(c)} ${s}`))));
      p.on("error", rej);
    });
    assert.match(out, /Wrote /);
    const reportPath = resolve(pluginRoot, "..", "docs/evidence/cross-over-report.md");
    const md = await readFile(reportPath, "utf8");
    assert.match(md, /paradiusMixed/);
    assert.match(md, /OPUS_ONLY/);
    assert.match(md, /SONNET_ONLY/);
    assert.match(md, /COMPOSER_ONLY/);
  });

  it("cross-over detection: default fixtures name t-06", async () => {
    const raw = await readFile(ticketsPath, "utf8");
    const fixtures = JSON.parse(raw);
    const prices = modelPricesForCalc({
      human_hours_per_subtask: 1.5,
      human_rate_usd_per_hour: 80,
    });
    const id = findCrossOverTicketId(fixtures, prices);
    assert.equal(id, "t-06");
  });
});
