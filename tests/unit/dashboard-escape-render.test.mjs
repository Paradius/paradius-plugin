import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("index.html does NOT use x-html on dispatch-tree / NDJSON data", async () => {
  const src = await readFile(resolve(pluginRoot, "src/dashboard/index.html"), "utf8");
  const offenders = [...src.matchAll(/x-html="([^"]+)"/g)].filter((m) => {
    const expr = m[1];
    if (/^'[^']*'$/.test(expr)) return false;
    return true;
  });
  assert.deepEqual(
    offenders.map((o) => o[0]),
    [],
    `forbidden x-html: ${offenders.map((o) => o[0]).join("; ")}`,
  );
});

test("dispatch-tree renderer uses x-text on role/status/ids", async () => {
  const src = await readFile(resolve(pluginRoot, "src/dashboard/index.html"), "utf8");
  assert.match(src, /x-text="\s*n\.role\s*"/);
  assert.match(src, /x-text="\s*n\.status\s*"/);
});
