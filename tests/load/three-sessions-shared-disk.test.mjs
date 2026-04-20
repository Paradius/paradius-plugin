import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Budget, getBudgetPath, writeBudget } from "../../dist/config/budget.mjs";

async function runSessionWork(cwd, sid, n) {
  await writeBudget(cwd, sid, {
    session_id: sid,
    dispatches: [],
    active_plan: {
      path: "plan.md",
      planner_dispatch_id: "pd1",
      subtasks: Array.from({ length: n }, (_, i) => ({
        id: `t${i}`,
        title: "x",
        status: "pending",
        decisions: [],
      })),
    },
  });
  const b = new Budget(getBudgetPath(cwd, sid), { sessionId: sid });
  for (let i = 0; i < n; i++) {
    await b.updateSubtaskStatus(`t${i}`, "done", `bc${i}.md`, ["dec"]);
  }
}

test("3 concurrent sessions leave 3 valid budget files and zero corruption", async () => {
  const cwd = join(tmpdir(), `pdx-load-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await Promise.all([
    runSessionWork(cwd, "sess-A", 5),
    runSessionWork(cwd, "sess-B", 5),
    runSessionWork(cwd, "sess-C", 5),
  ]);
  const files = (await readdir(join(cwd, ".cursor-session/budget"))).filter((f) =>
    f.endsWith(".json"),
  );
  assert.equal(files.length, 3, `expected 3 budget files, got ${files.length}`);
  for (const f of files) {
    const raw = await readFile(join(cwd, ".cursor-session/budget", f), "utf8");
    const parsed = JSON.parse(raw);
    assert.ok(parsed.session_id);
    for (const s of parsed.active_plan.subtasks) {
      assert.equal(s.status, "done");
    }
  }
  await rm(cwd, { recursive: true, force: true });
});

test("3 concurrent sessions leave ≤1 stale .lock after teardown", async () => {
  const cwd = join(tmpdir(), `pdx-load2-${Date.now()}`);
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  await Promise.all([
    runSessionWork(cwd, "sess-A", 3),
    runSessionWork(cwd, "sess-B", 3),
    runSessionWork(cwd, "sess-C", 3),
  ]);
  const files = await readdir(join(cwd, ".cursor-session/budget"));
  const stale = files.filter((f) => f.endsWith(".lock"));
  assert.ok(stale.length <= 1, `${stale.length} stale locks`);
  await rm(cwd, { recursive: true, force: true });
});
