import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("the stale .cursor/docs/paradius/OVERVIEW.md mirror does not exist", async () => {
  const stale = resolve(pluginRoot, ".cursor/docs/paradius/OVERVIEW.md");
  await assert.rejects(() => access(stale), /ENOENT/);
});
