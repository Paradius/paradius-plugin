import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { regenerateOverview } from "../../scripts/lib/gen-overview/index.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const overviewPath = resolve(pluginRoot, "assets/docs/paradius/OVERVIEW.md");

test("OVERVIEW.md is up to date with code sources", async () => {
  const prevLogScope = process.env.PARADIUS_LOG_SCOPE;
  Reflect.deleteProperty(process.env, "PARADIUS_LOG_SCOPE");
  try {
    const on_disk = await readFile(overviewPath, "utf8");
    const regenerated = await regenerateOverview(on_disk);
    if (on_disk !== regenerated) {
      const diffHint = firstDiffLine(on_disk, regenerated);
      assert.fail(
        `OVERVIEW.md drift detected. Run \`pnpm gen:overview\` and commit. First diff: ${diffHint}`,
      );
    }
  } finally {
    if (prevLogScope === undefined) Reflect.deleteProperty(process.env, "PARADIUS_LOG_SCOPE");
    else process.env.PARADIUS_LOG_SCOPE = prevLogScope;
  }
});

function firstDiffLine(a, b) {
  const al = a.split("\n");
  const bl = b.split("\n");
  for (let i = 0; i < Math.min(al.length, bl.length); i++) {
    if (al[i] !== bl[i]) {
      return `line ${i + 1}: on-disk="${al[i]?.slice(0, 80)}" expected="${bl[i]?.slice(0, 80)}"`;
    }
  }
  return `length differs: disk=${al.length} expected=${bl.length}`;
}
