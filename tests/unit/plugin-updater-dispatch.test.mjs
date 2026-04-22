import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeActiveSession } from "../../dist/lib/active-session-registry.mjs";
import { dispatchPluginUpdater } from "../../dist/roles/plugin-updater/dispatch-wiring.mjs";
import { installIsolatedParadiusRegistry } from "../helpers/isolated-paradius-home.mjs";

describe("dispatchPluginUpdater session id", () => {
  let registry;
  const prevSid = process.env.PARADIUS_SESSION_ID;

  beforeEach(async () => {
    registry = await installIsolatedParadiusRegistry();
    Reflect.deleteProperty(process.env, "PARADIUS_SESSION_ID");
    await writeActiveSession(
      {
        session_id: "sess-test-123",
        workspace_cwd: "/tmp/ws",
        activated_at: Date.now(),
        pid: process.pid,
      },
      process.cwd(),
    );
  });

  afterEach(async () => {
    await registry.restore();
    if (prevSid === undefined) {
      Reflect.deleteProperty(process.env, "PARADIUS_SESSION_ID");
    } else {
      process.env.PARADIUS_SESSION_ID = prevSid;
    }
  });

  it("uses resolveToolSessionId (active-session registry) when PARADIUS_SESSION_ID is unset", async () => {
    const out = await dispatchPluginUpdater(
      { role: "plugin-updater", task: "noop" },
      {
        pluginUpdaterLifecycle: async ({ sessionId }) => {
          assert.equal(sessionId, "sess-test-123");
          return { ok: true, message: "ok" };
        },
      },
    );
    assert.equal(out.ok, true);
    assert.equal(out.session_id, "sess-test-123");
  });
});
