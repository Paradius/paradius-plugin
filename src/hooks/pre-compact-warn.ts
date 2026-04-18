import { emit, emitError, readStdinJson } from "../lib/hook-io.js";

const HOOK = "pre-compact-warn";

async function main(): Promise<void> {
  try {
    await readStdinJson();
    emit({
      user_message:
        "About to compact context. Ensure .cursor-session/summary.md reflects current state. " +
        "Dispatcher state (budget, breadcrumbs) in .cursor-session/ persists across compaction.",
    });
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
