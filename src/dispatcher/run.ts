/**
 * CLI entry for manual dispatch checks (e.g. PARADIUS_PARENT_DISPATCH_ID for nested budget).
 * Usage: node dist/dispatcher/run.mjs <role> <task...>
 */
import { runDispatch } from "./session.js";

const role = process.argv[2];
const task = process.argv.slice(3).join(" ").trim();
if (!role || !task) {
  process.stderr.write("usage: node dist/dispatcher/run.mjs <role> <task>\n");
  process.exit(2);
}

const out = await runDispatch({ role, task });
process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
process.exit(out.ok ? 0 : 1);
