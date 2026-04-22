import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { bypassFilePath } from "../../dist/lib/bypass-state.mjs";
import {
  PARADIUS_BYPASS_CONFIRM_TOOL,
  handleParadiusBypassConfirm,
} from "../../dist/mcp-server/tools/paradius-bypass-confirm.mjs";
import {
  PARADIUS_BYPASS_TOOL,
  handleParadiusBypass,
} from "../../dist/mcp-server/tools/paradius-bypass.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));

describe("paradius_bypass nonce consent flow", () => {
  let cwd;
  let bypassRoot;
  let prevSid;
  let prevBypassRoot;

  beforeEach(() => {
    prevSid = process.env.PARADIUS_SESSION_ID;
    process.env.PARADIUS_SESSION_ID = "nonce-flow-sid";
    prevBypassRoot = process.env.PARADIUS_BYPASS_ROOT;
    bypassRoot = mkdtempSync(join(tmpdir(), "pbn-root-"));
    process.env.PARADIUS_BYPASS_ROOT = bypassRoot;
    cwd = mkdtempSync(join(tmpdir(), "pbn-cwd-"));
  });

  afterEach(async () => {
    if (prevSid === undefined) Reflect.deleteProperty(process.env, "PARADIUS_SESSION_ID");
    else process.env.PARADIUS_SESSION_ID = prevSid;
    if (prevBypassRoot === undefined) Reflect.deleteProperty(process.env, "PARADIUS_BYPASS_ROOT");
    else process.env.PARADIUS_BYPASS_ROOT = prevBypassRoot;
    const { rm } = await import("node:fs/promises");
    await rm(cwd, { recursive: true, force: true });
    await rm(bypassRoot, { recursive: true, force: true });
  });

  it("action on returns pending_consent with nonce and metadata", async () => {
    const r = await handleParadiusBypass(
      { action: "on", ttl_minutes: 20, reason: "test-reason" },
      cwd,
    );
    assert.equal(r.status, "pending_consent");
    assert.match(String(r.nonce ?? ""), /^[0-9a-f]{32}$/);
    assert.equal(r.session_id, "nonce-flow-sid");
    assert.equal(r.ttl_minutes, 20);
    assert.equal(r.reason, "test-reason");
    assert.ok(typeof r.confirmation_expires_at === "number");
    assert.ok(String(r.user_message ?? "").length > 0);
    assert.equal(PARADIUS_BYPASS_TOOL.name, "paradius_bypass");
    assert.match(PARADIUS_BYPASS_TOOL.description, /nonce|confirm|two-step/i);
    assert.equal(PARADIUS_BYPASS_CONFIRM_TOOL.name, "paradius_bypass_confirm");
  });

  it("confirm granted true activates bypass", async () => {
    const pending = await handleParadiusBypass({ action: "on", ttl_minutes: 15 }, cwd);
    assert.equal(pending.status, "pending_consent");
    const before = Date.now();
    const r = await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: true }, cwd);
    assert.equal(r.status, "activated");
    assert.equal(r.session_id, "nonce-flow-sid");
    assert.ok(r.expires_at >= before + 14 * 60_000 && r.expires_at <= before + 16 * 60_000);
    const p = bypassFilePath(cwd, "nonce-flow-sid");
    assert.ok(existsSync(p));
    const disk = JSON.parse(await readFile(p, "utf8"));
    assert.equal(disk.session_id, "nonce-flow-sid");
  });

  it("confirm granted false denies and does not write bypass marker", async () => {
    const pending = await handleParadiusBypass({ action: "on" }, cwd);
    assert.equal(pending.status, "pending_consent");
    const r = await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: false }, cwd);
    assert.equal(r.status, "denied_by_user");
    const p = bypassFilePath(cwd, "nonce-flow-sid");
    assert.equal(existsSync(p), false);
  });

  it("confirm with wrong nonce returns nonce_invalid_or_expired", async () => {
    const pending = await handleParadiusBypass({ action: "on" }, cwd);
    assert.equal(pending.status, "pending_consent");
    const wrong = "0".repeat(32);
    assert.notEqual(wrong, pending.nonce);
    const r = await handleParadiusBypassConfirm({ nonce: wrong, granted: true }, cwd);
    assert.equal(r.status, "nonce_invalid_or_expired");
  });

  it("confirm after pending TTL expires returns nonce_invalid_or_expired", async () => {
    const realNow = Date.now;
    try {
      let t = realNow();
      Date.now = () => t;
      const pending = await handleParadiusBypass({ action: "on" }, cwd);
      assert.equal(pending.status, "pending_consent");
      t += 130_000;
      const r = await handleParadiusBypassConfirm({ nonce: pending.nonce, granted: true }, cwd);
      assert.equal(r.status, "nonce_invalid_or_expired");
    } finally {
      Date.now = realNow;
    }
  });

  it("second action on overwrites pending so first nonce is no longer valid", async () => {
    const first = await handleParadiusBypass({ action: "on", ttl_minutes: 15 }, cwd);
    assert.equal(first.status, "pending_consent");
    const second = await handleParadiusBypass({ action: "on", ttl_minutes: 30 }, cwd);
    assert.equal(second.status, "pending_consent");
    assert.notEqual(first.nonce, second.nonce);
    const bad = await handleParadiusBypassConfirm({ nonce: first.nonce, granted: true }, cwd);
    assert.equal(bad.status, "nonce_invalid_or_expired");
    const ok = await handleParadiusBypassConfirm({ nonce: second.nonce, granted: true }, cwd);
    assert.equal(ok.status, "activated");
    assert.equal(ok.ttl_minutes, 30);
  });

  it("production tree has zero stale consent-flag module path references", async () => {
    const needle = "bypass" + "-consent";
    const skipDir = new Set(["node_modules", ".git", "dist", "tests"]);
    async function walk(dir) {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) {
          if (skipDir.has(e.name)) continue;
          await walk(p);
        } else if (e.isFile()) {
          const st = await stat(p);
          if (st.size > 2_000_000) continue;
          const text = await readFile(p, "utf8");
          assert.ok(!text.includes(needle), `unexpected ${needle} in ${relative(pluginRoot, p)}`);
        }
      }
    }
    for (const root of ["src", "scripts", "rules", "hooks", "assets", ".cursor-plugin"]) {
      try {
        await walk(join(pluginRoot, root));
      } catch (err) {
        const code = /** @type {NodeJS.ErrnoException} */ (err).code;
        if (code !== "ENOENT") throw err;
      }
    }
    for (const f of ["package.json", "mcp.json"]) {
      const text = await readFile(join(pluginRoot, f), "utf8");
      assert.ok(!text.includes(needle), `unexpected ${needle} in ${f}`);
    }
  });
});
