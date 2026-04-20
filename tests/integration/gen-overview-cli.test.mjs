import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const script = resolve(pluginRoot, "scripts/gen-overview.mjs");
const overview = resolve(pluginRoot, "assets/docs/paradius/OVERVIEW.md");

test("gen-overview --check exits 0 when OVERVIEW is up-to-date", async () => {
  const r0 = spawnSync(process.execPath, [script, "--write"], {
    cwd: pluginRoot,
    encoding: "utf8",
  });
  assert.equal(r0.status, 0, r0.stderr);
  const r = spawnSync(process.execPath, [script, "--check"], {
    cwd: pluginRoot,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, `stderr: ${r.stderr}`);
});

test("gen-overview --check exits 1 when OVERVIEW has drifted", async () => {
  const original = await readFile(overview, "utf8");
  try {
    const drift = original.replace(
      /<!-- paradius:gen section="hooks" -->[\s\S]*?<!-- \/paradius:gen -->/,
      '<!-- paradius:gen section="hooks" -->\nDRIFT\n<!-- /paradius:gen -->',
    );
    await writeFile(overview, drift, "utf8");
    const r = spawnSync(process.execPath, [script, "--check"], {
      cwd: pluginRoot,
      encoding: "utf8",
    });
    assert.equal(r.status, 1, "must fail");
    assert.match(r.stderr.toString() + r.stdout.toString(), /out of date|drift/i);
  } finally {
    await writeFile(overview, original, "utf8");
  }
});

test("gen-overview without flags exits 1 with usage (explicit --write|--check required)", async () => {
  const r = spawnSync(process.execPath, [script], {
    cwd: pluginRoot,
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /usage|--write|--check/i);
});
