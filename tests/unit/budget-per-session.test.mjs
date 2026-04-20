import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Budget, getBudgetPath, migrateLegacyBudgetIfNeeded } from "../../dist/config/budget.mjs";

describe("budget per session + migration", () => {
  let dir;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "paradius-budget-sess-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("uses distinct files for two session ids", async () => {
    const a = join(dir, ".cursor-session", "budget", "sess-a.json");
    const b = join(dir, ".cursor-session", "budget", "sess-b.json");
    assert.equal(getBudgetPath(dir, "sess-a"), a);
    assert.equal(getBudgetPath(dir, "sess-b"), b);
    const ba = new Budget(a, { sessionId: "sess-a" });
    const bb = new Budget(b, { sessionId: "sess-b" });
    await ba.increment("explore", { input: 0, output: 0, cacheRead: 0 });
    await bb.increment("explore", { input: 0, output: 0, cacheRead: 0 });
    const ra = JSON.parse(await readFile(a, "utf8"));
    const rb = JSON.parse(await readFile(b, "utf8"));
    assert.equal(ra.dispatches_count, 1);
    assert.equal(rb.dispatches_count, 1);
  });

  it("migrates legacy budget.json to budget/<sessionId>.json when session matches", async () => {
    await mkdir(join(dir, ".cursor-session"), { recursive: true });
    const legacy = join(dir, ".cursor-session/budget.json");
    await writeFile(
      legacy,
      JSON.stringify({
        session_id: "mig-1",
        started_at: new Date().toISOString(),
        dispatches_count: 2,
        tokens_accumulated: { input: 0, output: 0, cacheRead: 0 },
        caps: { max_dispatches_session: 10, max_tokens_warning: 500_000 },
        per_role_counts: {},
        dispatches: [],
      }),
    );
    await migrateLegacyBudgetIfNeeded(dir, "mig-1");
    const target = getBudgetPath(dir, "mig-1");
    await access(target);
    await assert.rejects(() => access(legacy));
    const raw = JSON.parse(await readFile(target, "utf8"));
    assert.equal(raw.session_id, "mig-1");
    assert.equal(raw.dispatches_count, 2);
  });
});
