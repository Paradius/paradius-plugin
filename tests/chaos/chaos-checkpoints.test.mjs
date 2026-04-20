import assert from "node:assert/strict";
import { mkdir, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { detectIncompleteSessions } from "../../dist/lib/session-reconstruction.mjs";
import { spawnAndKillAt } from "./helpers/spawn-and-kill.mjs";

const CHECKPOINTS = [
  "before-lock",
  "after-lock",
  "after-writeBudgetTmp",
  "after-renameBudget",
  "before-breadcrumb",
  "after-breadcrumb",
  "before-updateSubtaskStatus",
  "mid-updateSubtaskStatus",
  "after-updateSubtaskStatus",
  "before-emitFinal",
];

async function sessionDirExists(cwd) {
  try {
    const files = await readdir(join(cwd, ".cursor-session"));
    return files.some((f) => f.startsWith("sess-"));
  } catch {
    return false;
  }
}

for (const cp of CHECKPOINTS) {
  test(`kill -9 at ${cp} leaves session recoverable`, async () => {
    const cwd = join(tmpdir(), `pdx-chaos-${Date.now()}-${cp}`);
    await mkdir(join(cwd, ".cursor-session/budget"), { recursive: true });
    const exit = await spawnAndKillAt(cwd, cp);
    assert.ok(
      exit === null || exit === 0,
      `child exit unexpected: code=${String(exit)} (expected null for SIGKILL or 0 if finished)`,
    );
    const reports = await detectIncompleteSessions(cwd, { staleAfterMs: 0 });
    if (cp !== "before-lock") {
      assert.ok(
        reports.length > 0 || (await sessionDirExists(cwd)),
        "expected a disrupted session report or at least a session dir",
      );
    }
    await rm(cwd, { recursive: true, force: true });
  });
}
