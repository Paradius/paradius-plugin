import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPrintEnv } from "../../dist/dispatcher/session.mjs";

test("buildPrintEnv exports PARADIUS_SUBTASK_ID when subtaskId provided", () => {
  const env = buildPrintEnv({
    baseEnv: { HOME: "/h" },
    dispatchId: "d1",
    role: "implementer",
    parentSessionId: "sess-parent",
    subtaskId: "t-42",
    sessionDir: "/w/.cursor-session/sess-parent",
  });
  assert.equal(env.PARADIUS_SUBTASK_ID, "t-42");
  assert.equal(env.PARADIUS_SESSION_DIR, "/w/.cursor-session/sess-parent");
  assert.equal(env.PARADIUS_SUBAGENT_DISPATCH_ID, "d1");
});

test("buildPrintEnv omits PARADIUS_SUBTASK_ID when undefined", () => {
  const env = buildPrintEnv({
    baseEnv: { HOME: "/h" },
    dispatchId: "d1",
    role: "implementer",
    parentSessionId: "sess-parent",
    sessionDir: "/w/.cursor-session/sess-parent",
  });
  assert.equal(env.PARADIUS_SUBTASK_ID, undefined);
});

test("buildPrintEnv preserves baseEnv", () => {
  const env = buildPrintEnv({
    baseEnv: { FOO: "bar", HOME: "/h" },
    dispatchId: "d1",
    role: "implementer",
    parentSessionId: "sess-parent",
    sessionDir: "/w",
  });
  assert.equal(env.FOO, "bar");
  assert.equal(env.HOME, "/h");
});
