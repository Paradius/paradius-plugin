import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { bypassFilePath } from "../../dist/lib/bypass-state.mjs";
import { handleParadiusBypassConfirm } from "../../dist/mcp-server/tools/paradius-bypass-confirm.mjs";
import {
  PARADIUS_BYPASS_TOOL,
  handleParadiusBypass,
} from "../../dist/mcp-server/tools/paradius-bypass.mjs";

describe("paradius_bypass MCP tool", () => {
  it("tool metadata", () => {
    assert.equal(PARADIUS_BYPASS_TOOL.name, "paradius_bypass");
    assert.match(PARADIUS_BYPASS_TOOL.description, /bypass/i);
  });

  /** @type {string} */
  let cwd;
  /** @type {string | undefined} */
  let prevSid;
  /** @type {string | undefined} */
  let prevBypassRoot;
  /** @type {string} */
  let bypassRoot;

  beforeEach(() => {
    prevSid = process.env.PARADIUS_SESSION_ID;
    process.env.PARADIUS_SESSION_ID = "tooltest-sid-1";
    prevBypassRoot = process.env.PARADIUS_BYPASS_ROOT;
    bypassRoot = mkdtempSync(join(tmpdir(), "pbp-root-"));
    process.env.PARADIUS_BYPASS_ROOT = bypassRoot;
  });

  afterEach(async () => {
    if (prevSid === undefined) process.env.PARADIUS_SESSION_ID = undefined;
    else process.env.PARADIUS_SESSION_ID = prevSid;
    if (prevBypassRoot === undefined) process.env.PARADIUS_BYPASS_ROOT = undefined;
    else process.env.PARADIUS_BYPASS_ROOT = prevBypassRoot;
    const { rm } = await import("node:fs/promises");
    if (cwd) {
      await rm(cwd, { recursive: true, force: true });
      cwd = "";
    }
    if (bypassRoot) {
      await rm(bypassRoot, { recursive: true, force: true });
      bypassRoot = "";
    }
  });

  it("action on writes bypass file and returns activated after confirm", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    const before = Date.now();
    const pending = await handleParadiusBypass({ action: "on" }, cwd);
    assert.equal(pending.status, "pending_consent");
    const r = await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: true }, cwd);
    assert.equal(r.status, "activated");
    assert.equal(r.session_id, "tooltest-sid-1");
    assert.ok(typeof r.expires_at === "number");
    assert.ok(r.expires_at >= before + 14 * 60_000 && r.expires_at <= before + 16 * 60_000);
    assert.equal(r.ttl_minutes, 15);
    const p = bypassFilePath(cwd, "tooltest-sid-1");
    assert.ok(existsSync(p));
    const disk = JSON.parse(readFileSync(p, "utf8"));
    assert.equal(disk.session_id, "tooltest-sid-1");
    assert.match(String(r.user_message), /BYPASS ACTIVE/i);
  });

  it("action on with ttl_minutes 30 honors custom TTL", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    const before = Date.now();
    const pending = await handleParadiusBypass({ action: "on", ttl_minutes: 30 }, cwd);
    assert.equal(pending.status, "pending_consent");
    const r = await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: true }, cwd);
    assert.equal(r.status, "activated");
    assert.equal(r.ttl_minutes, 30);
    assert.ok(r.expires_at >= before + 29 * 60_000 && r.expires_at <= before + 31 * 60_000);
  });

  it("action on with ttl_minutes 0 or 61 returns invalid_input", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    const a = await handleParadiusBypass({ action: "on", ttl_minutes: 0 }, cwd);
    assert.equal(a.status, "invalid_input");
    const b = await handleParadiusBypass({ action: "on", ttl_minutes: 61 }, cwd);
    assert.equal(b.status, "invalid_input");
  });

  it("action status after on returns active with remaining_ms", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    const pending = await handleParadiusBypass({ action: "on", ttl_minutes: 20 }, cwd);
    assert.equal(pending.status, "pending_consent");
    await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: true }, cwd);
    const r = await handleParadiusBypass({ action: "status" }, cwd);
    assert.equal(r.status, "active");
    assert.ok(r.remaining_ms > 0);
    assert.equal(r.session_id, "tooltest-sid-1");
  });

  it("action status with no file returns inactive", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
    const r = await handleParadiusBypass({ action: "status" }, cwd);
    assert.equal(r.status, "inactive");
    assert.equal(r.session_id, "tooltest-sid-1");
  });

  it("action off clears file and was_active true", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    const pending = await handleParadiusBypass({ action: "on" }, cwd);
    assert.equal(pending.status, "pending_consent");
    await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: true }, cwd);
    const r = await handleParadiusBypass({ action: "off" }, cwd);
    assert.equal(r.status, "deactivated");
    assert.equal(r.was_active, true);
    assert.ok(!existsSync(bypassFilePath(cwd, "tooltest-sid-1")));
  });

  it("action off with no file returns was_active false", async () => {
    cwd = mkdtempSync(join(tmpdir(), "pbp-"));
    const r = await handleParadiusBypass({ action: "off" }, cwd);
    assert.equal(r.status, "deactivated");
    assert.equal(r.was_active, false);
  });
});
