import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBreadcrumb } from "../../dist/lib/breadcrumb.mjs";

test("writeBreadcrumb produces a complete file and no stray tmp in breadcrumbs dir", async () => {
  const cwd = join(tmpdir(), `pdx-bc-${Date.now()}`);
  const sessionDir = join(cwd, ".cursor-session/sess-x");
  await mkdir(join(sessionDir, "breadcrumbs"), { recursive: true });
  const path = await writeBreadcrumb({
    sessionDir,
    role: "implementer",
    taskAbbrev: "task",
    acpSessionId: "acp-1",
    model: "m1",
    modeId: "agent",
    durationMs: 12,
    usage: { input: 1, output: 2, cacheRead: 0 },
    toolCalls: 0,
    stopReason: "stop",
    decisions: ["alpha", "beta"],
  });
  const body = await readFile(path, "utf8");
  assert.match(body, /^role: implementer/);
  assert.ok(body.includes("decision: alpha"));
  const files = await readdir(join(sessionDir, "breadcrumbs"));
  const stray = files.filter((f) => f.includes(".tmp-"));
  assert.deepEqual(stray, []);
  await rm(cwd, { recursive: true });
});
