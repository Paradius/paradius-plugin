import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("no hook file starts with 'pre-'", async () => {
  const files = await readdir(resolve(pluginRoot, "src/hooks"));
  const offenders = files.filter((f) => f.startsWith("pre-") && f.endsWith(".ts"));
  assert.deepEqual(offenders, [], `rename to 'before-' prefix: ${offenders.join(", ")}`);
});
