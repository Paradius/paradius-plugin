#!/usr/bin/env node
/**
 * Test harness that mimics the MCP server's process lifecycle:
 * - tracks a detached child
 * - installs the same SIGTERM/SIGINT cleanup handlers installCleanupSignals
 * - prints the child pid to stdout so the test can verify liveness later
 *
 * Used by tests/integration/mcp-cleanup.test.mjs to test the real
 * parent-signal → handler → child-killed flow (not just the helper).
 */
import { spawn } from "node:child_process";
import { installCleanupSignals, trackChild } from "../../dist/dispatcher/spawn.mjs";

installCleanupSignals({ sigkillAfterMs: 100 });

const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e9)"], {
  detached: true,
  stdio: "ignore",
});
trackChild(child);

if (!child.pid) {
  process.stderr.write("harness: failed to obtain child pid\n");
  process.exit(2);
}

process.stdout.write(`CHILD_PID=${child.pid}\n`);

setInterval(() => {}, 1e9);
