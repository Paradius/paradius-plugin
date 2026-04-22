import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  ACTIVE_SESSION_TTL_MS,
  activeSessionPath,
  readActiveSession,
  readActiveSessionId,
  writeActiveSession,
} from "../../dist/lib/active-session-registry.mjs";

describe("active-session-registry", () => {
  let root;
  const prevOverride = process.env.PARADIUS_ACTIVE_SESSION_ROOT;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-active-session-"));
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

  it("write/read round-trips the payload", async () => {
    const payload = {
      session_id: "sess-123",
      workspace_cwd: "/tmp/fake-workspace",
      activated_at: Date.now(),
      pid: 42,
    };
    await writeActiveSession(payload);
    const row = await readActiveSession();
    assert.deepEqual(row, payload);
    assert.equal(await readActiveSessionId(), "sess-123");
  });

  it("persists optional ide_email when provided", async () => {
    const payload = {
      session_id: "sess-ide",
      workspace_cwd: "/tmp/fake-workspace",
      activated_at: Date.now(),
      pid: 43,
      ide_email: "user@example.com",
    };
    await writeActiveSession(payload);
    const row = await readActiveSession();
    assert.equal(row?.ide_email, "user@example.com");
  });

  it("rejects malformed ide_email via schema (silent drop of file)", async () => {
    await writeFile(
      activeSessionPath(),
      JSON.stringify({
        session_id: "sess-bad",
        workspace_cwd: "/tmp/x",
        activated_at: Date.now(),
        pid: 1,
        ide_email: "not-an-email",
      }),
      "utf8",
    );
    assert.equal(await readActiveSession(), null);
  });

  it("returns null when the file is absent", async () => {
    assert.equal(await readActiveSession(), null);
    assert.equal(await readActiveSessionId(), null);
  });

  it("returns null on corrupt JSON without throwing", async () => {
    await writeFile(activeSessionPath(), "{ not valid json", "utf8");
    assert.equal(await readActiveSession(), null);
  });

  it("returns null on schema mismatch without throwing", async () => {
    await writeFile(activeSessionPath(), JSON.stringify({ session_id: "x" }), "utf8");
    assert.equal(await readActiveSession(), null);
  });

  it("treats stale entries (past TTL) as absent and removes them", async () => {
    const stale = {
      session_id: "stale-sess",
      workspace_cwd: "/tmp/fake",
      activated_at: Date.now() - ACTIVE_SESSION_TTL_MS - 1_000,
      pid: 1,
    };
    await writeActiveSession(stale);
    assert.equal(await readActiveSession(), null);
    await assert.rejects(() => readFile(activeSessionPath()), /ENOENT/);
  });

  it("last-write wins when the same registry is written twice", async () => {
    const now = Date.now();
    await writeActiveSession({
      session_id: "older",
      workspace_cwd: "/tmp/a",
      activated_at: now,
      pid: 1,
    });
    await writeActiveSession({
      session_id: "newer",
      workspace_cwd: "/tmp/b",
      activated_at: now + 1,
      pid: 2,
    });
    const row = await readActiveSession();
    assert.equal(row?.session_id, "newer");
    assert.equal(row?.workspace_cwd, "/tmp/b");
  });
});
