import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { isProcessAlive } from "../../dist/lib/file-lock-payload.mjs";
import {
  PARADIUS_DASHBOARD_TOOL,
  handleParadiusDashboard,
} from "../../dist/mcp-server/tools/paradius-dashboard.mjs";
import { canDeliverSignals } from "../helpers/can-deliver-signals.mjs";

const TRAP_HELPER = fileURLToPath(
  new URL("../fixtures/dashboard/trap-sigterm.mjs", import.meta.url),
);

/**
 * @param {{ delayMs?: number; withUrl?: boolean; pid?: number }} opts
 */
function makeMockChild(opts = {}) {
  const delayMs = opts.delayMs ?? 15;
  const withUrl = opts.withUrl ?? true;
  const pid = opts.pid ?? 424_242;
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const c = new EventEmitter();
  c.stdout = stdout;
  c.stderr = stderr;
  c.pid = pid;
  c.kill = () => {};
  c.unref = () => {};
  setTimeout(() => {
    if (withUrl) {
      stdout.write("Dashboard running at http://127.0.0.1:5555/#/?token=abc\n");
    } else {
      stdout.write("booting...\n");
    }
  }, delayMs);
  return c;
}

describe("paradius_dashboard MCP tool", () => {
  it("tool constant name and description", () => {
    assert.equal(PARADIUS_DASHBOARD_TOOL.name, "paradius_dashboard");
    assert.match(PARADIUS_DASHBOARD_TOOL.description, /dashboard/i);
  });

  describe("with temp workspace", () => {
    /** @type {string} */
    let cwd;
    /** @type {import("node:child_process").ChildProcess[]} */
    const children = [];

    afterEach(() => {
      for (const ch of children) {
        try {
          ch.kill("SIGKILL");
        } catch {
          /* ignore */
        }
      }
      children.length = 0;
      try {
        if (cwd) rmSync(cwd, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      cwd = "";
    });

    it("status with no file returns not_running", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const r = await handleParadiusDashboard({ action: "status" }, cwd);
      assert.deepEqual(r, { status: "not_running" });
    });

    it("status with file + dead pid returns not_running and removes file", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const p = join(cwd, ".cursor-session", "dashboard.json");
      const prev = {
        pid: 2_000_002,
        url: "http://127.0.0.1:9/#/?token=x",
        port: 9,
        started_at: 1,
        command: "test",
      };
      writeFileSync(p, `${JSON.stringify(prev)}\n`);
      const r = await handleParadiusDashboard({ action: "status" }, cwd);
      assert.equal(r.status, "not_running");
      assert.deepEqual(r.previous, prev);
      assert.ok(!existsSync(p));
    });

    it("status with file + live pid returns running", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const helper = spawn(process.execPath, [TRAP_HELPER], { stdio: "ignore" });
      children.push(helper);
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(helper.pid);
      const p = join(cwd, ".cursor-session", "dashboard.json");
      writeFileSync(
        p,
        `${JSON.stringify({
          pid: helper.pid,
          url: "http://127.0.0.1:1/#/?token=z",
          port: 1,
          started_at: 99,
          command: "fixture",
        })}\n`,
      );
      const r = await handleParadiusDashboard({ action: "status" }, cwd);
      assert.equal(r.status, "running");
      assert.equal(r.pid, helper.pid);
      assert.equal(r.url, "http://127.0.0.1:1/#/?token=z");
      assert.equal(r.port, 1);
      assert.equal(r.started_at, 99);
    });

    it("start when a live pid already exists returns already_running and does not spawn", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const payload = {
        pid: process.pid,
        url: "http://127.0.0.1:7/#/?token=live",
        port: 7,
        started_at: 42,
        command: "fake",
      };
      writeFileSync(join(cwd, ".cursor-session", "dashboard.json"), `${JSON.stringify(payload)}\n`);
      let spawnCalls = 0;
      const r = await handleParadiusDashboard({ action: "start", port: 0 }, cwd, {
        spawnFn: () => {
          spawnCalls += 1;
          return makeMockChild({});
        },
      });
      assert.equal(spawnCalls, 0);
      assert.equal(r.status, "already_running");
      assert.equal(r.url, payload.url);
      assert.equal(r.pid, payload.pid);
      assert.equal(r.started_at, payload.started_at);
    });

    it("stop when no file returns not_running", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const r = await handleParadiusDashboard({ action: "stop" }, cwd);
      assert.deepEqual(r, { status: "not_running" });
    });

    it("stop with live pid sends SIGTERM and returns stopped", async (t) => {
      if (process.platform === "win32") return;
      if (!canDeliverSignals()) {
        t.skip("signal delivery blocked by sandbox; cannot assert SIGTERM stops child");
        return;
      }
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const helper = spawn(process.execPath, [TRAP_HELPER], { stdio: "ignore" });
      children.push(helper);
      await new Promise((r) => setTimeout(r, 150));
      assert.ok(helper.pid);
      writeFileSync(
        join(cwd, ".cursor-session", "dashboard.json"),
        `${JSON.stringify({
          pid: helper.pid,
          url: "http://127.0.0.1:2/#/?token=z",
          port: 2,
          started_at: 3,
          command: "fixture",
        })}\n`,
      );
      const r = await handleParadiusDashboard({ action: "stop" }, cwd);
      assert.equal(r.status, "stopped");
      assert.equal(r.previous_pid, helper.pid);
      assert.ok(!existsSync(join(cwd, ".cursor-session", "dashboard.json")));
      await new Promise((r) => setTimeout(r, 200));
      assert.ok(!isProcessAlive(helper.pid));
    });

    it("start with mocked spawn writes dashboard.json and returns started", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const r = await handleParadiusDashboard({ action: "start", port: 0 }, cwd, {
        spawnFn: (_cmd, args, opts) => {
          assert.equal(opts?.detached, true);
          assert.ok(args?.includes("analytics"));
          assert.ok(args?.includes("--no-open"));
          return makeMockChild({ pid: 424_001, withUrl: true, delayMs: 20 });
        },
      });
      assert.equal(r.status, "started");
      assert.equal(r.url, "http://127.0.0.1:5555/#/?token=abc");
      assert.equal(r.pid, 424_001);
      assert.equal(r.port, 5555);
      const p = join(cwd, ".cursor-session", "dashboard.json");
      assert.ok(existsSync(p));
      const disk = JSON.parse(readFileSync(p, "utf8"));
      assert.equal(disk.pid, 424_001);
      assert.equal(disk.url, r.url);
    });

    it("start timeout when URL never appears returns start_failed", async () => {
      cwd = mkdtempSync(join(tmpdir(), "paradius-dash-"));
      mkdirSync(join(cwd, ".cursor-session"), { recursive: true });
      const r = await handleParadiusDashboard({ action: "start", port: 0 }, cwd, {
        urlWaitTimeoutMs: 200,
        spawnFn: () => makeMockChild({ withUrl: false, delayMs: 0 }),
      });
      assert.equal(r.status, "start_failed");
      assert.equal(r.reason, "timeout waiting for URL");
      assert.match(String(r.log), /booting/);
    });
  });
});
