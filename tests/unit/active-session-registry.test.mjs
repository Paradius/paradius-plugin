import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  ACTIVE_SESSION_TTL_MS,
  activeSessionPath,
  cwdHash,
  readActiveSession,
  readActiveSessionId,
  resolveMostRecentActiveSessionId,
  writeActiveSession,
} from "../../dist/lib/active-session-registry.mjs";
import { installIsolatedParadiusRegistry } from "../helpers/isolated-paradius-home.mjs";

describe("active-session-registry", () => {
  let registry;

  beforeEach(async () => {
    registry = await installIsolatedParadiusRegistry();
  });

  afterEach(async () => {
    await registry.restore();
  });

  it("cwdHash: distinct paths produce distinct hashes", () => {
    assert.notEqual(cwdHash("/a"), cwdHash("/b"));
  });

  it("cwdHash: symlink target matches resolved directory", async () => {
    const t = await mkdtemp(join(tmpdir(), "paradius-sym-"));
    const realDir = join(t, "real");
    const linkPath = join(t, "link");
    await mkdir(realDir, { recursive: true });
    await symlink(realDir, linkPath, "dir");
    assert.equal(cwdHash(linkPath), cwdHash(realDir));
  });

  it("cwdHash: unicode path does not throw and yields 16 hex chars", () => {
    const h = cwdHash("/proyectos/ñoño");
    assert.match(h, /^[0-9a-f]{16}$/);
  });

  it("readActiveSessionId: workspace A is invisible from workspace B", async () => {
    const a = await mkdtemp(join(tmpdir(), "paradius-wa-"));
    const b = await mkdtemp(join(tmpdir(), "paradius-wb-"));
    await writeActiveSession(
      {
        session_id: "sess-a",
        workspace_cwd: a,
        activated_at: Date.now(),
        pid: 1,
      },
      a,
    );
    assert.equal(await readActiveSessionId(b), null);
  });

  it("readActiveSessionId: same cwd returns the written session_id", async () => {
    const a = await mkdtemp(join(tmpdir(), "paradius-wa-"));
    await writeActiveSession(
      {
        session_id: "sess-round",
        workspace_cwd: a,
        activated_at: Date.now(),
        pid: 2,
      },
      a,
    );
    assert.equal(await readActiveSessionId(a), "sess-round");
  });

  it("readActiveSession: TTL expired returns null and deletes the shard file", async () => {
    const c = await mkdtemp(join(tmpdir(), "paradius-wstale-"));
    await writeActiveSession(
      {
        session_id: "stale",
        workspace_cwd: c,
        activated_at: Date.now() - ACTIVE_SESSION_TTL_MS - 1,
        pid: 1,
      },
      c,
    );
    assert.equal(await readActiveSession(c), null);
    const path = activeSessionPath(c);
    await assert.rejects(() => readFile(path, "utf8"), /ENOENT/);
  });

  it("activeSessionPath without cwd does not use a sessions/ shard", () => {
    const p = activeSessionPath();
    assert.equal(p.split(/[/\\]/).includes("sessions"), false);
  });

  it("write/read round-trips the payload (sharded)", async () => {
    const w = await mkdtemp(join(tmpdir(), "paradius-ws-"));
    const payload = {
      session_id: "sess-123",
      workspace_cwd: w,
      activated_at: Date.now(),
      pid: 42,
    };
    await writeActiveSession(payload, w);
    const row = await readActiveSession(w);
    assert.deepEqual(row, payload);
    assert.equal(await readActiveSessionId(w), "sess-123");
  });

  it("persists optional ide_email when provided", async () => {
    const w = await mkdtemp(join(tmpdir(), "paradius-ide-"));
    const payload = {
      session_id: "sess-ide",
      workspace_cwd: w,
      activated_at: Date.now(),
      pid: 43,
      ide_email: "user@example.com",
    };
    await writeActiveSession(payload, w);
    const row = await readActiveSession(w);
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

  it("treats entries within 23h as valid (global)", async () => {
    const payload = {
      session_id: "sess-23h",
      workspace_cwd: "/tmp/fake",
      activated_at: Date.now() - 23 * 60 * 60 * 1000,
      pid: 1,
    };
    await writeActiveSession(payload);
    const row = await readActiveSession();
    assert.equal(row?.session_id, "sess-23h");
  });

  it("last-write wins when the same sharded registry is written twice", async () => {
    const w = await mkdtemp(join(tmpdir(), "paradius-lw-"));
    const now = Date.now();
    await writeActiveSession(
      {
        session_id: "older",
        workspace_cwd: w,
        activated_at: now,
        pid: 1,
      },
      w,
    );
    await writeActiveSession(
      {
        session_id: "newer",
        workspace_cwd: w,
        activated_at: now + 1,
        pid: 2,
      },
      w,
    );
    const row = await readActiveSession(w);
    assert.equal(row?.session_id, "newer");
    assert.equal(row?.workspace_cwd, w);
  });
});

describe("resolveMostRecentActiveSessionId", () => {
  let registry;

  beforeEach(async () => {
    registry = await installIsolatedParadiusRegistry();
  });

  afterEach(async () => {
    await registry.restore();
  });

  it("returns null when there are no sharded registries", async () => {
    assert.equal(await resolveMostRecentActiveSessionId(), null);
  });

  it("ignores the legacy global file at the base path", async () => {
    await writeActiveSession({
      session_id: "global-only",
      workspace_cwd: "/tmp/x",
      activated_at: Date.now(),
      pid: 1,
    });
    assert.equal(await resolveMostRecentActiveSessionId(), null);
  });

  it("with one valid shard returns that session_id", async () => {
    const w = await mkdtemp(join(tmpdir(), "paradius-mr-1-"));
    await writeActiveSession(
      {
        session_id: "one-shard",
        workspace_cwd: w,
        activated_at: Date.now(),
        pid: 1,
      },
      w,
    );
    assert.equal(await resolveMostRecentActiveSessionId(), "one-shard");
  });

  it("with two valid shards returns the more recent activated_at", async () => {
    const t = Date.now();
    const a = await mkdtemp(join(tmpdir(), "paradius-mr-2a-"));
    const b = await mkdtemp(join(tmpdir(), "paradius-mr-2b-"));
    await writeActiveSession({ session_id: "older", workspace_cwd: a, activated_at: t, pid: 1 }, a);
    await writeActiveSession(
      { session_id: "newer", workspace_cwd: b, activated_at: t + 10_000, pid: 2 },
      b,
    );
    assert.equal(await resolveMostRecentActiveSessionId(), "newer");
  });

  it("excludes an expired shard and returns the other", async () => {
    const stale = await mkdtemp(join(tmpdir(), "paradius-mr-st-"));
    const fresh = await mkdtemp(join(tmpdir(), "paradius-mr-fr-"));
    await writeActiveSession(
      {
        session_id: "stale",
        workspace_cwd: stale,
        activated_at: Date.now() - ACTIVE_SESSION_TTL_MS - 1,
        pid: 1,
      },
      stale,
    );
    await writeActiveSession(
      {
        session_id: "fresh",
        workspace_cwd: fresh,
        activated_at: Date.now(),
        pid: 2,
      },
      fresh,
    );
    assert.equal(await resolveMostRecentActiveSessionId(), "fresh");
  });

  it("returns null when every shard is expired (files cleaned when read)", async () => {
    const w1 = await mkdtemp(join(tmpdir(), "paradius-mr-e1-"));
    const w2 = await mkdtemp(join(tmpdir(), "paradius-mr-e2-"));
    const staleT = Date.now() - ACTIVE_SESSION_TTL_MS - 1;
    await writeActiveSession(
      { session_id: "gone-a", workspace_cwd: w1, activated_at: staleT, pid: 1 },
      w1,
    );
    await writeActiveSession(
      { session_id: "gone-b", workspace_cwd: w2, activated_at: staleT, pid: 2 },
      w2,
    );
    assert.equal(await resolveMostRecentActiveSessionId(), null);
  });
});
