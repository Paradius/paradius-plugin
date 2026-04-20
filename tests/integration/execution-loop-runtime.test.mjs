import assert from "node:assert/strict";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { writeBreadcrumb } from "../../dist/lib/breadcrumb.mjs";

const fixtureBase = {
  taskAbbrev: "test",
  acpSessionId: "acp-test",
  model: "test-model",
  modeId: "test-mode",
  durationMs: 0,
  usage: { input: 0, output: 0, cacheRead: 0 },
  toolCalls: 0,
  stopReason: "end_turn",
};

async function writeRoleBreadcrumb(sessionDir, role) {
  await writeBreadcrumb({
    sessionDir,
    role,
    ...fixtureBase,
  });
}

async function listRolesFromSession(sessionRoot) {
  const crumbsDir = join(sessionRoot, "breadcrumbs");
  const files = (await readdir(crumbsDir)).filter((f) => f.endsWith(".md")).sort();
  const roles = [];
  for (const f of files) {
    const body = await readFile(join(crumbsDir, f), "utf8");
    const first = body.split("\n")[0] ?? "";
    const m = first.match(/^role:\s*(.+)$/);
    if (m) roles.push(m[1].trim());
  }
  return roles;
}

test("full loop: brainstorming → planner → implementer × N → code-reviewer → verifier", async () => {
  const cwd = join(tmpdir(), `pdx-el-${Date.now()}`);
  const sid = "sess-full";
  const sessionRoot = join(cwd, ".cursor-session", sid);
  await mkdir(join(sessionRoot, "breadcrumbs"), { recursive: true });
  await writeRoleBreadcrumb(sessionRoot, "brainstorming");
  await writeRoleBreadcrumb(sessionRoot, "planner");
  await writeRoleBreadcrumb(sessionRoot, "implementer");
  await writeRoleBreadcrumb(sessionRoot, "implementer");
  await writeRoleBreadcrumb(sessionRoot, "code-reviewer");
  await writeRoleBreadcrumb(sessionRoot, "verifier");
  const roles = await listRolesFromSession(sessionRoot);
  assert.equal(roles[0], "brainstorming");
  assert.equal(roles[roles.length - 1], "verifier");
  assert.ok(roles.includes("planner"));
  assert.ok(roles.includes("code-reviewer"));
  await rm(cwd, { recursive: true, force: true });
});

test("fast-exit shape: single implementer breadcrumb only", async () => {
  const cwd = join(tmpdir(), `pdx-el2-${Date.now()}`);
  const sid = "sess-fast";
  const sessionRoot = join(cwd, ".cursor-session", sid);
  await mkdir(join(sessionRoot, "breadcrumbs"), { recursive: true });
  await writeRoleBreadcrumb(sessionRoot, "implementer");
  const roles = await listRolesFromSession(sessionRoot);
  assert.deepEqual(roles, ["implementer"]);
  await rm(cwd, { recursive: true, force: true });
});
