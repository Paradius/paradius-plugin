import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Budget } from "../../dist/config/budget.mjs";

describe("Budget", () => {
  let dir;
  let stateFile;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-budget-"));
    stateFile = join(dir, "budget.json");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("allows dispatches while under the session cap", async () => {
    const budget = new Budget(stateFile, { sessionId: "test-session" });
    const check = await budget.check("explore");
    assert.deepEqual(check, { ok: true });
  });

  it("denies with SESSION_CAP after 10 dispatches on default caps", async () => {
    const budget = new Budget(stateFile, { sessionId: "test-session" });
    for (let i = 0; i < 10; i += 1) {
      await budget.increment("explore", { input: 1, output: 1, cacheRead: 0 });
    }
    const check = await budget.check("explore");
    assert.equal(check.ok, false);
    assert.equal(check.reason, "SESSION_CAP");
  });

  it("respects per-role cap (implementer=20) when global cap is bumped", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "test-session",
      caps: { max_dispatches_session: 100 },
    });
    for (let i = 0; i < 20; i += 1) {
      await budget.increment("implementer", { input: 0, output: 0, cacheRead: 0 });
    }
    const check = await budget.check("implementer");
    assert.equal(check.ok, false);
    assert.equal(check.reason, "ROLE_CAP");

    const other = await budget.check("explore");
    assert.deepEqual(other, { ok: true });
  });

  it("summary accumulates tokens across dispatches", async () => {
    const budget = new Budget(stateFile, { sessionId: "test-session" });
    await budget.increment("explore", { input: 1000, output: 500, cacheRead: 100 });
    await budget.increment("verifier", { input: 2000, output: 1000, cacheRead: 200 });
    const summary = await budget.summary();
    assert.equal(summary.used, 2);
    assert.equal(summary.cap, 10);
    assert.equal(summary.tokens, 1000 + 500 + 100 + 2000 + 1000 + 200);
    assert.equal(summary.warning, false);
  });

  it("persists state between instances", async () => {
    const a = new Budget(stateFile, { sessionId: "persist-session" });
    await a.increment("explore", { input: 100, output: 50, cacheRead: 0 });

    const b = new Budget(stateFile, { sessionId: "different-session" });
    const summary = await b.summary();
    assert.equal(summary.used, 1);
  });

  it("serializes concurrent increments without lost writes", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "concurrent",
      caps: { max_dispatches_session: 100 },
    });
    await Promise.all(
      Array.from({ length: 20 }, () =>
        budget.increment("explore", { input: 0, output: 0, cacheRead: 0 }),
      ),
    );
    const other = new Budget(stateFile, { sessionId: "other" });
    const summary = await other.summary();
    assert.equal(summary.used, 20);
  });
});
