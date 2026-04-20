import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

test("outlier-brainstorm skill file exists", async () => {
  await access(resolve(pluginRoot, "assets/skills/outlier-brainstorm/SKILL.md"));
});

test("outlier-brainstorm references design-patterns directory", async () => {
  const src = await readFile(
    resolve(pluginRoot, "assets/skills/outlier-brainstorm/references/design-patterns-index.md"),
    "utf8",
  );
  assert.match(src, /design-patterns/);
});

test("ROLES_TABLE no longer contains 'outlier'", () => {
  assert.equal(ROLES_TABLE.outlier, undefined);
});
