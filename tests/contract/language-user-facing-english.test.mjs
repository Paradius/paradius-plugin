import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));

const SPANISH_MARKERS = [
  "\\bVas a correr\\b",
  "\\bConfirmás\\b",
  "\\bQuerés\\b",
  "\\binvocá\\b",
  "\\bretomá\\b",
  "\\busá\\b",
  "\\bdispatches\\b.*\\bpasale\\b",
  "\\bNunca desde chat\\b",
  "\\bno puede ejecutar\\b",
  "\\bsolo opera en\\b",
  "\\bdebe usar\\b",
  "\\bAbrí terminal\\b",
  "\\b¿Confirmás\\b",
];

async function readSrc(path) {
  return await readFile(resolve(pluginRoot, path), "utf8");
}

const FILES = [
  "src/lib/shell-mutator-policy.ts",
  "src/lib/nested-opus-guard.ts",
  "src/hooks/session-start.ts",
];

for (const f of FILES) {
  test(`${f} contains no Spanish enforcement strings`, async () => {
    const src = await readSrc(f);
    const offenders = [];
    for (const pat of SPANISH_MARKERS) {
      const re = new RegExp(pat, "i");
      if (re.test(src)) offenders.push(pat);
    }
    assert.deepEqual(offenders, [], `Spanish markers in ${f}: ${offenders.join("; ")}`);
  });
}
