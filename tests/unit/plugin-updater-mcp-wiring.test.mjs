import assert from "node:assert/strict";
import { test } from "node:test";
import { handleParadiusDispatch } from "../../dist/mcp-server/tools/paradius-dispatch.mjs";

test("dispatch({role:'plugin-updater'}) invokes runPluginUpdaterLifecycle (not LLM)", async () => {
  let lifecycleCalled = 0;
  const fakeLifecycle = async () => {
    lifecycleCalled++;
    return { ok: true, message: "Ready to promote. SHA deadbeef" };
  };
  const r = await handleParadiusDispatch(
    {
      role: "plugin-updater",
      task: "update ensureDevRepo contract",
      updater: { changeLines: ["propagate pull stderr"] },
    },
    { pluginUpdaterLifecycle: fakeLifecycle },
  );
  assert.equal(r.ok, true);
  assert.equal(lifecycleCalled, 1, "lifecycle should be invoked exactly once");
  assert.match(r.result, /Ready to promote/);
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
