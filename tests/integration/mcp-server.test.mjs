import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";

const SERVER = new URL("../../dist/mcp-server.mjs", import.meta.url).pathname;

/**
 * Best-effort kill. Sandboxed environments (Cursor agent sandbox, seccomp,
 * bubblewrap) may return EACCES from `child.kill()` even for our own direct
 * child. The child is a test-scoped MCP server and will be reaped when the
 * test process exits, so we MUST NOT leak an EACCES out of `finally`.
 */
function softKill(proc, signal) {
  try {
    proc.kill(signal);
  } catch {
    /* sandbox may block the signal; child dies when parent exits */
  }
}

function rpc(proc, msg) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("rpc timeout")), 5000);
    const onData = (chunk) => {
      const lines = String(chunk).split("\n").filter(Boolean);
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line);
          if (parsed.id === msg.id) {
            clearTimeout(timer);
            proc.stdout.off("data", onData);
            resolve(parsed);
          }
        } catch {
          // skip non-json lines
        }
      }
    };
    proc.stdout.on("data", onData);
    proc.stdin.write(`${JSON.stringify(msg)}\n`);
  });
}

describe("mcp-server paradius_dispatch tool", () => {
  it("lists paradius_dispatch tool", async () => {
    const proc = spawn("node", [SERVER], { stdio: ["pipe", "pipe", "pipe"] });
    try {
      await rpc(proc, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "t", version: "0" },
        },
      });
      proc.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
      );
      const res = await rpc(proc, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
      const names = (res.result?.tools ?? []).map((t) => t.name);
      assert.ok(names.includes("paradius_dispatch"), `names=${names.join(",")}`);
    } finally {
      softKill(proc);
    }
  });

  it("returns INVALID_ROLE for unknown role", async () => {
    const proc = spawn("node", [SERVER], { stdio: ["pipe", "pipe", "pipe"] });
    try {
      await rpc(proc, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "t", version: "0" },
        },
      });
      proc.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
      );
      const res = await rpc(proc, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "paradius_dispatch", arguments: { role: "no-such-role", task: "noop" } },
      });
      const text = res.result?.content?.[0]?.text ?? "";
      const parsed = JSON.parse(text);
      assert.equal(parsed.ok, false);
      assert.equal(parsed.error?.code, "INVALID_ROLE");
    } finally {
      softKill(proc);
    }
  });

  it("accepts subtask_id on paradius_dispatch (passes schema)", async () => {
    // Point at /bin/false so the print client exits fast instead of hanging
    // on a real cursor-agent spawn (which this test does not care about —
    // we only assert that schema validation did not reject subtask_id).
    const proc = spawn("node", [SERVER], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, PARADIUS_CURSOR_AGENT_BIN: "/bin/false" },
    });
    try {
      await rpc(proc, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "t", version: "0" },
        },
      });
      proc.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
      );
      const res = await rpc(proc, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "paradius_dispatch",
          arguments: { role: "implementer", task: "noop subtask_id wiring", subtask_id: "t-42" },
        },
      });
      const text = res.result?.content?.[0]?.text ?? "";
      const parsed = JSON.parse(text);
      assert.notEqual(
        parsed.error?.code,
        "INVALID_ARGUMENT",
        `unexpected schema failure: ${text.slice(0, 200)}`,
      );
    } finally {
      softKill(proc);
    }
  });

  it("returns INVALID_ARGUMENT for schema validation failure", async () => {
    const proc = spawn("node", [SERVER], { stdio: ["pipe", "pipe", "pipe"] });
    try {
      await rpc(proc, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "t", version: "0" },
        },
      });
      proc.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
      );
      const res = await rpc(proc, {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "paradius_dispatch", arguments: { role: "implementer" } },
      });
      const text = res.result?.content?.[0]?.text ?? "";
      const parsed = JSON.parse(text);
      assert.equal(parsed.ok, false);
      assert.equal(parsed.error?.code, "INVALID_ARGUMENT");
    } finally {
      softKill(proc);
    }
  });
});
