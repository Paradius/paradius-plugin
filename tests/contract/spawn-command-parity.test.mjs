import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const overview = resolve(pluginRoot, "assets/docs/paradius/OVERVIEW.md");
const resolveBinary = resolve(pluginRoot, "src/dispatcher/resolve-binary.ts");

test("OVERVIEW spawn-command reference matches src/dispatcher/resolve-binary.ts order", async () => {
  const rb = await readFile(resolveBinary, "utf8");
  assert.ok(rb.includes('whichFn("cursor-agent")'), "resolve-binary should prefer cursor-agent");
  assert.ok(rb.includes('whichFn("agent")'), "resolve-binary should fall back to agent");

  const ov = await readFile(overview, "utf8");
  const mention = ov.match(/`([\w-]+) --print/);
  assert.ok(mention, "OVERVIEW does not mention the spawn command");
  assert.equal(
    mention[1],
    "cursor-agent",
    `OVERVIEW should document cursor-agent as primary CLI (got ${mention[1]})`,
  );
});
