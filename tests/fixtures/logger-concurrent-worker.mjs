#!/usr/bin/env node
/**
 * Worker for logger-concurrent.test.mjs.
 * argv: <cwd> <workerId> <numLines>
 * Appends `numLines` NDJSON rows via logParadius to exercise POSIX atomic append under contention.
 */
import { logParadius } from "../../dist/lib/logger.mjs";

const [cwd, workerId, numStr] = process.argv.slice(2);
if (!cwd || !workerId || !numStr) {
  process.stderr.write("usage: logger-concurrent-worker.mjs <cwd> <workerId> <numLines>\n");
  process.exit(2);
}
const n = Number.parseInt(numStr, 10);

async function main() {
  for (let i = 0; i < n; i++) {
    await logParadius(cwd, { event: "concurrent.append", workerId, i });
  }
}

void main();
