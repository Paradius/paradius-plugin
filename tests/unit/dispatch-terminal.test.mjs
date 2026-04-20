import assert from "node:assert/strict";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BudgetDispatchSchema, getBudgetPath, writeBudget } from "../../dist/config/budget.mjs";
import { applyDispatchTerminal } from "../../dist/lib/dispatch-terminal.mjs";

test("applyDispatchTerminal writes dispatch row and advances subtask atomically", async () => {
  const cwd = join(tmpdir(), `paradius-dt-${Date.now()}-${Math.random()}`);
  const sid = "sess-atom1";
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const iso = new Date().toISOString();
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [{ id: "t1", title: "x", status: "in_flight", decisions: [] }],
    },
  });
  const path = getBudgetPath(cwd, sid);
  const endedAt = new Date().toISOString();
  const ok1 = await applyDispatchTerminal(path, sid, {
    dispatch: {
      id: "d-dispatch-1",
      role: "implementer",
      tier: "executor",
      tokens_in: 0,
      tokens_out: 0,
      started_at: iso,
      ended_at: endedAt,
      status: "ok",
    },
    roleName: "implementer",
    dispatchId: "d-dispatch-1",
    outputOk: true,
    subtaskId: "t1",
    plan: null,
    decisions: ["use zod"],
    breadcrumbPath: "001_implementer.md",
  });
  assert.equal(ok1.ok, true);
  const state = JSON.parse(await readFile(path, "utf8"));
  assert.equal(state.dispatches.length, 1);
  assert.equal(state.dispatches[0].status, "ok");
  const t1 = state.active_plan.subtasks.find((s) => s.id === "t1");
  assert.equal(t1.status, "done");
  assert.deepEqual(t1.decisions, ["use zod"]);
  await rm(cwd, { recursive: true });
});

test("applyDispatchTerminal returns BUDGET_DESYNC when subtask id is unknown (no budget write)", async () => {
  const cwd = join(tmpdir(), `paradius-dt2-${Date.now()}-${Math.random()}`);
  const sid = "sess-atom2";
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const iso = new Date().toISOString();
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "p0",
      subtasks: [{ id: "t1", title: "x", status: "pending", decisions: [] }],
    },
  });
  const path = getBudgetPath(cwd, sid);
  const endedAt = new Date().toISOString();
  const r = await applyDispatchTerminal(path, sid, {
    dispatch: {
      id: "d2",
      role: "implementer",
      tier: "executor",
      tokens_in: 0,
      tokens_out: 0,
      started_at: iso,
      ended_at: endedAt,
      status: "ok",
    },
    roleName: "implementer",
    dispatchId: "d2",
    outputOk: true,
    subtaskId: "nonexistent",
    plan: null,
    decisions: [],
    breadcrumbPath: "X.md",
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, "BUDGET_DESYNC");
  const state = JSON.parse(await readFile(path, "utf8"));
  assert.equal(state.dispatches.length, 0);
  assert.equal(state.active_plan.subtasks[0].status, "pending");
  await rm(cwd, { recursive: true });
});

test("applyDispatchTerminal persists concrete model id on the written dispatch row", async () => {
  const cwd = join(tmpdir(), `paradius-dt-model-${Date.now()}-${Math.random()}`);
  const sid = "sess-model";
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const iso = new Date().toISOString();
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
  });
  const path = getBudgetPath(cwd, sid);
  const endedAt = new Date().toISOString();
  const r = await applyDispatchTerminal(path, sid, {
    dispatch: {
      id: "d-composer",
      role: "explore",
      tier: "executor",
      tokens_in: 10,
      tokens_out: 5,
      started_at: iso,
      ended_at: endedAt,
      status: "ok",
    },
    roleName: "explore",
    dispatchId: "d-composer",
    outputOk: true,
    plan: null,
    breadcrumbPath: "",
    model: "composer-2",
  });
  assert.equal(r.ok, true);
  const state = JSON.parse(await readFile(path, "utf8"));
  assert.equal(state.dispatches.length, 1);
  assert.equal(state.dispatches[0].model, "composer-2");
  await rm(cwd, { recursive: true });
});

test("applyDispatchTerminal omits model when caller does not supply one (back-compat)", async () => {
  const cwd = join(tmpdir(), `paradius-dt-nomodel-${Date.now()}-${Math.random()}`);
  const sid = "sess-nomodel";
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const iso = new Date().toISOString();
  await writeBudget(cwd, sid, { session_id: sid, dispatches: [] });
  const path = getBudgetPath(cwd, sid);
  const endedAt = new Date().toISOString();
  const r = await applyDispatchTerminal(path, sid, {
    dispatch: {
      id: "d-legacy",
      role: "explore",
      tier: "executor",
      tokens_in: 0,
      tokens_out: 0,
      started_at: iso,
      ended_at: endedAt,
      status: "ok",
    },
    roleName: "explore",
    dispatchId: "d-legacy",
    outputOk: true,
    plan: null,
    breadcrumbPath: "",
  });
  assert.equal(r.ok, true);
  const state = JSON.parse(await readFile(path, "utf8"));
  assert.equal(state.dispatches.length, 1);
  assert.equal(state.dispatches[0].model, undefined);
  await rm(cwd, { recursive: true });
});

test("BudgetDispatchSchema accepts rows with and without model (back-compat)", () => {
  const withModel = BudgetDispatchSchema.parse({
    id: "d1",
    role: "implementer",
    tier: "executor",
    tokens_in: 0,
    tokens_out: 0,
    started_at: "2026-04-20T00:00:00Z",
    ended_at: "2026-04-20T00:00:01Z",
    status: "ok",
    model: "composer-2",
  });
  assert.equal(withModel.model, "composer-2");
  const withoutModel = BudgetDispatchSchema.parse({
    id: "d2",
    role: "implementer",
    tier: "executor",
    tokens_in: 0,
    tokens_out: 0,
    started_at: "2026-04-20T00:00:00Z",
    ended_at: "2026-04-20T00:00:01Z",
    status: "ok",
  });
  assert.equal(withoutModel.model, undefined);
});
