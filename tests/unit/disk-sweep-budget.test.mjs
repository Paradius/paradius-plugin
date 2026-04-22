import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { BudgetStateSchema, getBudgetPath } from "../../dist/config/budget.mjs";
import { diskSweep, sweepBudgetFiles } from "../../dist/lib/disk-sweep.mjs";

function isoDaysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function minimalBudget(sessionId) {
  return BudgetStateSchema.parse({
    session_id: sessionId,
    started_at: isoDaysAgo(40),
    dispatches_count: 0,
    tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
    caps: { max_dispatches_session: 80, max_tokens_warning: 500000 },
    per_role_counts: {},
    dispatches: [],
  });
}

describe("sweepBudgetFiles", () => {
  let cwd;
  afterEach(async () => {
    if (cwd) await rm(cwd, { recursive: true, force: true });
  });

  it("among old budgets keeps maxSessions newest by mtime and deletes the rest", async () => {
    cwd = await mkdtemp(join(tmpdir(), "pdx-bud-"));
    const budgetDir = join(cwd, ".cursor-session", "budget");
    await mkdir(budgetDir, { recursive: true });
    for (let i = 0; i < 5; i += 1) {
      const id = `sess-${String(i).padStart(2, "0")}`;
      const state = minimalBudget(id);
      const p = getBudgetPath(cwd, id);
      await writeFile(p, `${JSON.stringify(state)}\n`, "utf8");
      const day = 10 + i;
      const old = new Date(`2020-01-${String(day).padStart(2, "0")}T12:00:00.000Z`);
      await utimes(p, old, old);
    }
    const n = await sweepBudgetFiles(cwd, undefined, {
      maxAgeDays: 1,
      maxSessions: 2,
    });
    assert.equal(n, 3);
    const left = (await readdir(budgetDir)).filter((f) => f.endsWith(".json")).sort();
    assert.deepEqual(left, ["sess-03.json", "sess-04.json"]);
  });

  it("skips currentSessionId", async () => {
    cwd = await mkdtemp(join(tmpdir(), "pdx-bud-"));
    const id = "current-x";
    await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
    const p = getBudgetPath(cwd, id);
    await writeFile(p, `${JSON.stringify(minimalBudget(id))}\n`, "utf8");
    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await utimes(p, old, old);
    const n = await sweepBudgetFiles(cwd, "current-x", { maxAgeDays: 1, maxSessions: 0 });
    assert.equal(n, 0);
    const body = await readFile(p, "utf8");
    assert.ok(body.length > 0);
  });

  it("skips budget with non-terminal active plan subtasks", async () => {
    cwd = await mkdtemp(join(tmpdir(), "pdx-bud-"));
    const id = "plan-pend";
    await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
    const st = {
      ...minimalBudget(id),
      active_plan: {
        path: "p.md",
        planner_dispatch_id: "d0",
        subtasks: [{ id: "s1", title: "t", status: "pending" }],
      },
    };
    const p = getBudgetPath(cwd, id);
    await writeFile(p, `${JSON.stringify(BudgetStateSchema.parse(st))}\n`, "utf8");
    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await utimes(p, old, old);
    const n = await sweepBudgetFiles(cwd, undefined, { maxAgeDays: 1, maxSessions: 0 });
    assert.equal(n, 0);
  });

  it("leaves corrupt JSON in place (not deleted)", async () => {
    cwd = await mkdtemp(join(tmpdir(), "pdx-bud-"));
    const budgetDir = join(cwd, ".cursor-session", "budget");
    await mkdir(budgetDir, { recursive: true });
    const p = join(budgetDir, "bad.json");
    await writeFile(p, "NOT_JSON{{{", "utf8");
    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await utimes(p, old, old);
    const n = await sweepBudgetFiles(cwd, undefined, { maxAgeDays: 1, maxSessions: 0 });
    assert.equal(n, 0);
    const still = await readFile(p, "utf8");
    assert.equal(still, "NOT_JSON{{{");
  });

  it(".session.done on session dir does not protect budget file", async () => {
    cwd = await mkdtemp(join(tmpdir(), "pdx-bud-"));
    const id = "closed-mark";
    await mkdir(join(cwd, ".cursor-session", id), { recursive: true });
    await writeFile(join(cwd, ".cursor-session", id, ".session.done"), "{}\n", "utf8");
    await mkdir(join(cwd, ".cursor-session", "budget"), { recursive: true });
    const p = getBudgetPath(cwd, id);
    await writeFile(p, `${JSON.stringify(minimalBudget(id))}\n`, "utf8");
    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await utimes(p, old, old);
    const n = await sweepBudgetFiles(cwd, undefined, { maxAgeDays: 1, maxSessions: 0 });
    assert.equal(n, 1);
  });

  it("diskSweep includes removedBudget in result", async () => {
    cwd = await mkdtemp(join(tmpdir(), "pdx-bud-"));
    const r = await diskSweep(cwd);
    assert.equal(r.removedBudget, 0);
    assert.equal(typeof r.removedTmp, "number");
  });
});
