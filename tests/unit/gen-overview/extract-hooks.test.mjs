import assert from "node:assert/strict";
import { test } from "node:test";
import { extractHooks } from "../../../scripts/lib/gen-overview/extract-hooks.mjs";

test("extractHooks reads hooks/hooks-cursor.json and emits normalized entries", async () => {
  const snap = await extractHooks();
  assert.ok(Array.isArray(snap.entries));
  assert.ok(snap.entries.length >= 6);
  for (const h of snap.entries) {
    assert.ok(h.event, "event field required");
    assert.ok(h.hookId, "hookId derived from command path");
    assert.equal(typeof h.failClosed, "boolean");
  }
});

test("extractHooks records matcher strings verbatim", async () => {
  const snap = await extractHooks();
  const agentDeny = snap.entries.find((h) => h.hookId === "before-shell-agent-deny");
  assert.ok(agentDeny);
  assert.match(agentDeny.matcher ?? "", /cursor-agent|agent/);
});

test("failClosedCoverage returns percentage and list of omissions", async () => {
  const snap = await extractHooks();
  assert.equal(typeof snap.failClosedCoverage.percent, "number");
  assert.ok(Array.isArray(snap.failClosedCoverage.omitting));
  for (const id of snap.failClosedCoverage.omitting) {
    assert.equal(typeof id, "string");
  }
});
