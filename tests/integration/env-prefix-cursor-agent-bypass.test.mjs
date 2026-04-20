import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("manifest matcher catches `env FOO=1 cursor-agent --print`", async () => {
  const hooks = JSON.parse(await readFile(resolve(pluginRoot, "hooks/hooks-cursor.json"), "utf8"));
  const entry = hooks.hooks.beforeShellExecution.find((h) =>
    h.command.includes("before-shell-agent-deny"),
  );
  assert.ok(entry);
  const matcher = new RegExp(entry.matcher);
  for (const cmd of [
    "cursor-agent --print",
    "env FOO=1 cursor-agent --print",
    "exec cursor-agent --print",
    "FOO=1 cursor-agent --print",
    ";cursor-agent --print",
    "&&cursor-agent --print",
    "`cursor-agent --print`",
    "$(cursor-agent --print)",
  ]) {
    assert.ok(matcher.test(cmd), `matcher should hit: ${cmd}`);
  }
});

test("hook binary denies env-prefix cursor-agent invocations end-to-end", () => {
  const hookEntry = resolve(pluginRoot, "dist/hooks/before-shell-agent-deny.mjs");
  for (const cmd of ["env FOO=1 cursor-agent --print 'x'", "FOO=1 cursor-agent --print 'x'"]) {
    const r = spawnSync("node", [hookEntry], {
      input: JSON.stringify({ command: cmd }),
      encoding: "utf8",
    });
    assert.equal(r.status, 0);
    const out = JSON.parse(r.stdout);
    assert.equal(out.permission, "deny", `${cmd} must be denied`);
  }
});
