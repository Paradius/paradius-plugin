import assert from "node:assert/strict";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Budget, getBudgetPath } from "../../dist/config/budget.mjs";

test("loadOrInit returns fresh state for unknown session", async () => {
  const cwd = join(tmpdir(), `bdg-${Date.now()}-${Math.random()}`);
  await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
  const b = new Budget(getBudgetPath(cwd, "sess-x"), { sessionId: "sess-x" });
  const s = await b.loadOrInit();
  assert.equal(s.session_id, "sess-x");
  assert.deepEqual(s.dispatches, []);
  await rm(cwd, { recursive: true });
});
