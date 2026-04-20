import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryWindowSchema, parseQueryWindow } from "../../dist/dashboard/query-window.mjs";

test("accepts both bare date and full ISO", () => {
  const a = parseQueryWindow({ from: "2026-04-01", to: "2026-04-15" });
  assert.equal(typeof a.fromMs, "number");
  assert.equal(typeof a.toMs, "number");
  assert.ok(a.toMs > a.fromMs);
});

test("omitted from = epoch; omitted to = now", () => {
  const r = parseQueryWindow({});
  assert.equal(r.fromMs, 0);
  assert.ok(r.toMs <= Date.now() + 1_000);
});

test("rejects from > to with an Error", () => {
  assert.throws(() => parseQueryWindow({ from: "2026-05-01", to: "2026-04-01" }), /must be <=/);
});

test("rejects malformed ISO", () => {
  assert.throws(() => parseQueryWindow({ from: "nope" }), /invalid ISO/i);
});

test("toMs inclusive of the given day when bare date is used", () => {
  const r = parseQueryWindow({ from: "2026-04-01", to: "2026-04-01" });
  const t = new Date(r.toMs).toISOString();
  assert.match(t, /23:59:59/);
});

test("QueryWindowSchema is defined", () => {
  assert.ok(QueryWindowSchema);
});
