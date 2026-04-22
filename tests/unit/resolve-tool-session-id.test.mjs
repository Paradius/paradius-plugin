import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeActiveSession } from "../../dist/lib/active-session-registry.mjs";
import { resolveToolSessionId } from "../../dist/lib/session-state.mjs";

const VALID = "a496e4b9-1234-4f62-ab55-31622fdd341f";
const VALID_2 = "b21a7777-5678-4111-a222-333311220044";

describe("resolveToolSessionId", () => {
  let root;
  const prevOverride = process.env.PARADIUS_ACTIVE_SESSION_ROOT;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-tool-session-"));
    process.env.PARADIUS_ACTIVE_SESSION_ROOT = root;
  });

  afterEach(async () => {
    if (prevOverride === undefined) {
      Reflect.deleteProperty(process.env, "PARADIUS_ACTIVE_SESSION_ROOT");
    } else {
      process.env.PARADIUS_ACTIVE_SESSION_ROOT = prevOverride;
    }
    await rm(root, { recursive: true, force: true });
  });

  it("uses the explicit id when valid, regardless of env or registry", async () => {
    await writeActiveSession({
      session_id: VALID,
      workspace_cwd: "/tmp/x",
      activated_at: Date.now(),
      pid: 1,
    });
    const id = await resolveToolSessionId(
      { PARADIUS_SESSION_ID: "env-wins-wrong" },
      { explicitId: VALID_2 },
    );
    assert.equal(id, VALID_2);
  });

  it("reads PARADIUS_SESSION_ID env when no explicit id is given", async () => {
    const id = await resolveToolSessionId({ PARADIUS_SESSION_ID: VALID });
    assert.equal(id, VALID);
  });

  it("falls back to the active-session registry when env is empty", async () => {
    await writeActiveSession({
      session_id: VALID,
      workspace_cwd: "/tmp/x",
      activated_at: Date.now(),
      pid: 1,
    });
    const id = await resolveToolSessionId({});
    assert.equal(id, VALID);
  });

  it("returns 'unknown' when no source can provide a valid id", async () => {
    const id = await resolveToolSessionId({});
    assert.equal(id, "unknown");
  });

  it("ignores a registry entry with an invalid session id and returns 'unknown'", async () => {
    // Zod's `string().min(1)` accepts any non-empty string, so we pick one
    // that is explicitly rejected by `isValidSessionId` (contains a space).
    await writeActiveSession({
      session_id: "bad id with space",
      workspace_cwd: "/tmp/x",
      activated_at: Date.now(),
      pid: 1,
    });
    const id = await resolveToolSessionId({});
    assert.equal(id, "unknown");
  });
});
