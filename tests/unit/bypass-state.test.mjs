import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  bypassFilePath,
  clearBypass,
  readBypass,
  writeBypass,
} from "../../dist/lib/bypass-state.mjs";

describe("bypass-state", () => {
  /** @type {string} */
  let dir;
  const sid = "test-bypass-sid";

  afterEach(async () => {
    if (dir) {
      const { rm } = await import("node:fs/promises");
      await rm(dir, { recursive: true, force: true });
      dir = "";
    }
  });

  it("readBypass returns null when file missing", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const row = await readBypass(dir, sid);
    assert.equal(row, null);
  });

  it("readBypass returns null when JSON corrupt (no throw)", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const p = bypassFilePath(dir, sid);
    mkdirSync(join(dir, ".cursor-session", "bypass"), { recursive: true });
    writeFileSync(p, "{ not json");
    const row = await readBypass(dir, sid);
    assert.equal(row, null);
  });

  it("readBypass returns null when schema invalid (missing session_id)", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const p = bypassFilePath(dir, sid);
    mkdirSync(join(dir, ".cursor-session", "bypass"), { recursive: true });
    writeFileSync(p, JSON.stringify({ activated_at: 1, expires_at: Date.now() + 60_000 }));
    const row = await readBypass(dir, sid);
    assert.equal(row, null);
  });

  it("readBypass returns null and unlinks when expired", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const p = bypassFilePath(dir, sid);
    mkdirSync(join(dir, ".cursor-session", "bypass"), { recursive: true });
    writeFileSync(
      p,
      JSON.stringify({
        session_id: sid,
        activated_at: 0,
        expires_at: 1,
      }),
    );
    const row = await readBypass(dir, sid, 999_999_999);
    assert.equal(row, null);
    assert.ok(!existsSync(p));
  });

  it("readBypass returns null when session_id mismatches file contents", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const p = bypassFilePath(dir, sid);
    mkdirSync(join(dir, ".cursor-session", "bypass"), { recursive: true });
    writeFileSync(
      p,
      JSON.stringify({
        session_id: "other-id",
        activated_at: 0,
        expires_at: Date.now() + 600_000,
      }),
    );
    const row = await readBypass(dir, sid);
    assert.equal(row, null);
    assert.ok(existsSync(p));
  });

  it("writeBypass creates directory and round-trips via readBypass", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const now = Date.now();
    const payload = {
      session_id: sid,
      activated_at: now,
      expires_at: now + 120_000,
      reason: "unit",
    };
    await writeBypass(dir, payload);
    const p = bypassFilePath(dir, sid);
    assert.ok(existsSync(p));
    const row = await readBypass(dir, sid, now + 1000);
    assert.ok(row);
    assert.equal(row.session_id, sid);
    assert.equal(row.reason, "unit");
  });

  it("writeBypass throws on invalid payload", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    await assert.rejects(
      writeBypass(dir, {
        session_id: sid,
        activated_at: 0,
        expires_at: 0,
      }),
    );
  });

  it("clearBypass returns true when file existed, false when missing", async () => {
    dir = mkdtempSync(join(tmpdir(), "bps-"));
    const p = bypassFilePath(dir, sid);
    mkdirSync(join(dir, ".cursor-session", "bypass"), { recursive: true });
    writeFileSync(
      p,
      JSON.stringify({
        session_id: sid,
        activated_at: 1,
        expires_at: Date.now() + 600_000,
      }),
    );
    const a = await clearBypass(dir, sid);
    assert.equal(a, true);
    const b = await clearBypass(dir, sid);
    assert.equal(b, false);
  });
});
