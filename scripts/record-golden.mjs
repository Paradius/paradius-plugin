#!/usr/bin/env node
/**
 * Record a real dispatch to tests/fixtures/golden-traces/<role>.jsonl (requires agent CLI).
 * Usage: pnpm record:golden <role> "<task>"
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [role, ...taskParts] = process.argv.slice(2);
const task = taskParts.join(" ").trim();
if (!role || !task) {
  process.stderr.write('usage: node scripts/record-golden.mjs <role> "<task>"\n');
  process.exit(2);
}
const out = join(root, "tests/fixtures/golden-traces", `${role}.jsonl`);
mkdirSync(dirname(out), { recursive: true });
const child = spawn("node", [join(root, "dist/dispatcher/run.mjs"), role, task], {
  cwd: root,
  env: { ...process.env, PARADIUS_RECORD: out },
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 1));
