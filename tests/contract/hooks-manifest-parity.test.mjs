import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { extractHooks } from "../../scripts/lib/gen-overview/extract-hooks.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const hooksJsonPath = resolve(pluginRoot, "hooks/hooks-cursor.json");

test("beforeMCPExecution hook is failClosed with timeout=10", async () => {
  const snap = await extractHooks();
  const h = snap.entries.find(
    (e) => e.event === "beforeMCPExecution" && e.hookId === "before-mcp-dispatch",
  );
  assert.ok(h, "before-mcp-dispatch hook registered");
  assert.equal(h.failClosed, true, "must be failClosed (invariant §17 #7)");
  assert.equal(h.timeout, 10);
});

test("both beforeShellExecution hooks are failClosed (mutator + agent deny)", async () => {
  const snap = await extractHooks();
  const shells = snap.entries.filter((e) => e.event === "beforeShellExecution");
  assert.equal(shells.length, 2);
  for (const h of shells) {
    assert.equal(h.failClosed, true, `${h.hookId} must be failClosed`);
  }
});

test("beforeReadFile secrets hook is failClosed", async () => {
  const snap = await extractHooks();
  const h = snap.entries.find((e) => e.hookId === "before-read-file-secrets");
  assert.ok(h);
  assert.equal(h.failClosed, true);
});

test("mutator-deny comes BEFORE agent-deny in hooks-cursor.json beforeShellExecution order", async () => {
  const raw = JSON.parse(await readFile(hooksJsonPath, "utf8"));
  const shells = raw.hooks.beforeShellExecution;
  assert.equal(shells.length, 2);
  assert.match(shells[0].command, /before-shell-mutator-deny/);
  assert.match(shells[1].command, /before-shell-agent-deny/);
});

test("afterMCPExecution is intentionally NOT failClosed (documented trade-off)", async () => {
  const snap = await extractHooks();
  const h = snap.entries.find((e) => e.hookId === "after-mcp-dispatch");
  assert.ok(h);
  assert.equal(h.failClosed, false, "documented trade-off — update §7 if changed");
});

test("preToolUse task-deny hook is failClosed", async () => {
  const snap = await extractHooks();
  const h = snap.entries.find(
    (e) => e.event === "preToolUse" && e.hookId === "before-tool-task-deny",
  );
  assert.ok(h);
  assert.equal(h.failClosed, true);
});

test("preCompact warn hook is intentionally NOT failClosed (diagnostic)", async () => {
  const snap = await extractHooks();
  const h = snap.entries.find((e) => e.hookId === "before-compact-warn");
  assert.ok(h);
  assert.equal(h.failClosed, false);
});
