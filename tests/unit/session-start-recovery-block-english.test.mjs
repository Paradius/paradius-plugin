import assert from "node:assert/strict";
import { test } from "node:test";
import { renderIncompleteBlock } from "../../dist/lib/session-start-render.mjs";

test("renderIncompleteBlock is English", () => {
  const txt = renderIncompleteBlock([
    { sessionId: "sess-x", kind: "disrupted", idle_ms: 10 * 60_000 },
  ]);
  assert.doesNotMatch(txt, /Querés|invocá|retomá|Sesiones incompletas detectadas/i);
  assert.match(txt, /Incomplete sessions detected/);
});

test("renderIncompleteBlock suggests paradius_recover_session, NOT paradius_dispatch('main')", () => {
  const txt = renderIncompleteBlock([
    { sessionId: "sess-x", kind: "disrupted", idle_ms: 10 * 60_000 },
  ]);
  assert.match(txt, /paradius_recover_session\(\{\s*session_id:\s*"sess-x"/);
  assert.doesNotMatch(txt, /paradius_dispatch\("main"/);
});

test("renderIncompleteBlock labels kind per row", () => {
  const txt = renderIncompleteBlock([
    { sessionId: "a", kind: "disrupted", idle_ms: 0 },
    { sessionId: "b", kind: "plan-incomplete", idle_ms: 0, pending_subtasks: ["t2"] },
    { sessionId: "c", kind: "unclosed", idle_ms: 0 },
  ]);
  assert.match(txt, /a \(disrupted\)/);
  assert.match(txt, /b \(plan-incomplete, pending: t2\)/);
  assert.match(txt, /c \(unclosed\)/);
});

test("renderIncompleteBlock returns empty string when no rows", () => {
  assert.equal(renderIncompleteBlock([]), "");
});
