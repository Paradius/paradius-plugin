import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Budget, BudgetStateSchema, RESERVATION_TTL_MS } from "../../dist/config/budget.mjs";

describe("Budget reservations (atomic slot reservation, no TOCTOU)", () => {
  let dir;
  let stateFile;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-budget-reserve-"));
    stateFile = join(dir, "budget.json");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("sequential reserve → commit → check remaining", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 2 },
    });
    const r = await budget.reserve("d1", "explore");
    assert.equal(r.ok, true);
    assert.equal(r.token, "d1");

    const afterReserveRaw = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(afterReserveRaw.pending.length, 1);
    assert.equal(afterReserveRaw.pending[0].id, "d1");
    assert.equal(afterReserveRaw.pending[0].role, "explore");

    await budget.commit("d1", "explore", { input: 10, output: 5, cacheRead: 2 });
    const afterCommit = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(afterCommit.pending.length, 0);
    assert.equal(afterCommit.dispatches_count, 1);
    assert.equal(afterCommit.tokens_accumulated.input, 10);
    assert.equal(afterCommit.tokens_accumulated.output, 5);
    assert.equal(afterCommit.tokens_accumulated.cacheRead, 2);

    const summary = await budget.summary();
    assert.equal(summary.used, 1);
    assert.equal(summary.cap, 2);
  });

  it("reserve → cancel restores the slot", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 1 },
    });
    const r1 = await budget.reserve("d1", "explore");
    assert.equal(r1.ok, true);

    const r2 = await budget.reserve("d2", "explore");
    assert.equal(r2.ok, false);
    assert.equal(r2.reason, "SESSION_CAP");

    await budget.cancel("d1");
    const afterCancel = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(afterCancel.pending.length, 0);
    assert.equal(afterCancel.dispatches_count, 0);

    const r3 = await budget.reserve("d3", "explore");
    assert.equal(r3.ok, true);
  });

  it("cancel is idempotent — OK when the id was never pending", async () => {
    const budget = new Budget(stateFile, { sessionId: "s" });
    await budget.cancel("does-not-exist");
    await budget.cancel("does-not-exist");
    const summary = await budget.summary();
    assert.equal(summary.used, 0);
  });

  it("two concurrent reserves at cap=1: exactly one succeeds under real withFileLock", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 1 },
    });
    const [r1, r2] = await Promise.all([
      budget.reserve("A", "explore"),
      budget.reserve("B", "explore"),
    ]);
    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    assert.equal(successes.length, 1, `expected 1 success, got ${successes.length}`);
    assert.equal(failures.length, 1, `expected 1 failure, got ${failures.length}`);
    assert.equal(failures[0].reason, "SESSION_CAP");

    const state = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(state.pending.length, 1);
    assert.equal(state.pending[0].id, successes[0].token);
  });

  it("large concurrent burst at cap=3: exactly 3 succeed, others fail", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 3 },
    });
    const ids = Array.from({ length: 12 }, (_, i) => `d${String(i).padStart(2, "0")}`);
    const results = await Promise.all(ids.map((id) => budget.reserve(id, "explore")));
    const successes = results.filter((r) => r.ok);
    assert.equal(successes.length, 3, `expected exactly 3 successes, got ${successes.length}`);
    const state = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(state.pending.length, 3);
  });

  it("TTL expiry: a stale pending entry is swept on next reserve, freeing the slot", async () => {
    await mkdir(dirname(stateFile), { recursive: true });
    const now = Date.now();
    const seed = BudgetStateSchema.parse({
      session_id: "s",
      started_at: new Date(now).toISOString(),
      dispatches_count: 0,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 1, max_tokens_warning: 500_000 },
      per_role_counts: {},
      dispatches: [],
      pending: [
        {
          id: "zombie",
          role: "explore",
          started_at: now - RESERVATION_TTL_MS - 60_000,
        },
      ],
    });
    await writeFile(stateFile, `${JSON.stringify(seed, null, 2)}\n`);

    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 1 },
    });
    const r = await budget.reserve("fresh", "explore");
    assert.equal(r.ok, true, "expected stale sweep to free the cap=1 slot");

    const after = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(after.pending.length, 1);
    assert.equal(after.pending[0].id, "fresh");
  });

  it("legacy budget without `pending` field still parses and reserves", async () => {
    await mkdir(dirname(stateFile), { recursive: true });
    const legacy = {
      session_id: "legacy",
      started_at: new Date().toISOString(),
      dispatches_count: 1,
      tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
      caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
      per_role_counts: { explore: 1 },
      dispatches: [],
    };
    await writeFile(stateFile, JSON.stringify(legacy));

    const budget = new Budget(stateFile, { sessionId: "legacy" });
    const state = await budget.load();
    assert.deepEqual(state.pending, []);

    const r = await budget.reserve("d1", "explore");
    assert.equal(r.ok, true);
    const raw = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(raw.pending.length, 1);
    assert.equal(raw.dispatches_count, 1);
  });

  it("check() accounts for live pending reservations (advisory path stays in sync with reserve)", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 1 },
    });
    const adv1 = await budget.check("explore");
    assert.equal(adv1.ok, true);

    await budget.reserve("d1", "explore");
    const adv2 = await budget.check("explore");
    assert.equal(adv2.ok, false);
    assert.equal(adv2.reason, "SESSION_CAP");
  });

  it("commit without a prior reserve still bumps counters (drift-tolerant)", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 5 },
    });
    await budget.commit("orphan", "explore", { input: 1, output: 2, cacheRead: 0 });
    const raw = JSON.parse(await readFile(stateFile, "utf8"));
    assert.equal(raw.dispatches_count, 1);
    assert.equal(raw.per_role_counts.explore, 1);
    assert.equal(raw.pending.length, 0);
  });

  it("role cap is enforced across live pending entries", async () => {
    const budget = new Budget(stateFile, {
      sessionId: "s",
      caps: { max_dispatches_session: 100 },
    });
    const reservations = [];
    for (let i = 0; i < 10; i += 1) {
      const r = await budget.reserve(`p${String(i)}`, "planner");
      assert.equal(r.ok, true, `reserve #${String(i)} should have succeeded`);
      reservations.push(r);
    }
    const roleOver = await budget.reserve("p-overflow", "planner");
    assert.equal(roleOver.ok, false);
    assert.equal(roleOver.reason, "ROLE_CAP");
    const otherRole = await budget.reserve("e1", "explore");
    assert.equal(otherRole.ok, true);
  });
});
