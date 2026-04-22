import assert from "node:assert/strict";
import { test } from "node:test";
import { handleParadiusDispatch } from "../../dist/mcp-server/tools/paradius-dispatch.mjs";

test("dispatch({role:'plugin-updater'}) invokes runPluginUpdaterLifecycle (not LLM)", async () => {
  let lifecycleCalled = 0;
  let lastInput = null;
  const fakeLifecycle = async (input) => {
    lifecycleCalled++;
    lastInput = input;
    return { ok: true, message: "Validation passed at /dev/repo." };
  };
  const r = await handleParadiusDispatch(
    {
      role: "plugin-updater",
      task: "validate current dev-repo worktree",
    },
    { pluginUpdaterLifecycle: fakeLifecycle },
  );
  assert.equal(r.ok, true);
  assert.equal(lifecycleCalled, 1, "lifecycle should be invoked exactly once");
  assert.match(r.result, /Validation passed/);
  assert.ok(lastInput?.sessionId, "wiring must pass a sessionId to the lifecycle");
  assert.ok(lastInput?.dispatchId, "wiring must pass a dispatchId to the lifecycle");
  // Wiring no longer threads an `updater` payload — the lifecycle is purely a validator.
  assert.equal(
    lastInput?.changeLines,
    undefined,
    "validator-only lifecycle must not receive changeLines",
  );
});

test("dispatch({role:'plugin-updater'}) returns PLUGIN_UPDATER_LIFECYCLE_FAILED on lifecycle failure", async () => {
  const fakeLifecycle = async () => ({
    ok: false,
    message: "Failed at step validate. pnpm test failed",
  });
  const r = await handleParadiusDispatch(
    { role: "plugin-updater", task: "x" },
    { pluginUpdaterLifecycle: fakeLifecycle },
  );
  assert.equal(r.ok, false);
  assert.equal(r.error?.code, "PLUGIN_UPDATER_LIFECYCLE_FAILED");
  assert.match(r.error?.message ?? "", /validate/);
});
