import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLES_TABLE } from "../../dist/config/roles/data.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const known = new Set(Object.keys(ROLES_TABLE));

/** Matches role assignments in markdown / JS (quoted or bare identifier). */
const ROLE_REF_RE = /\brole:\s*"?([a-z][a-z0-9-]+)"?/g;
/** Quoted role only (avoids TS type lines in fenced code inside markdown). */
const ROLE_QUOTED_RE = /\brole:\s*"([a-z][a-z0-9-]+)"/g;
/** `paradius_dispatch("roleName",` or `paradius_dispatch('roleName',` */
const DISPATCH_STR_RE = /\bparadius_dispatch\(\s*["']([a-z][a-z0-9-]+)["']/g;

async function walkFiles(root, extTest) {
  const out = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        await walk(p);
      } else if (e.isFile() && extTest(e.name)) {
        out.push(p);
      }
    }
  }
  await walk(root);
  return out;
}

async function collectRefs(root, extTest, mode) {
  const found = new Map();
  const files = await walkFiles(root, extTest);
  const res = mode === "docs" ? [ROLE_QUOTED_RE, DISPATCH_STR_RE] : [ROLE_REF_RE, DISPATCH_STR_RE];
  for (const abs of files) {
    const rel = abs.slice(root.length + 1);
    const src = await readFile(abs, "utf8");
    for (const re of res) {
      re.lastIndex = 0;
      for (const m of src.matchAll(re)) {
        const name = m[1];
        if (!name) continue;
        if (!found.has(name)) found.set(name, []);
        found.get(name).push(`${rel}:${src.slice(0, m.index).split("\n").length}`);
      }
    }
  }
  return found;
}

test("every role reference in assets/agents/**/*.md points to a real role", async () => {
  const agentsDir = resolve(pluginRoot, "assets/agents");
  const refs = await collectRefs(agentsDir, (n) => n.endsWith(".md"), "default");
  const unknown = [...refs.keys()].filter((n) => !known.has(n));
  if (unknown.length > 0) {
    const detail = unknown.map((u) => `${u} at ${refs.get(u)[0]}`).join("; ");
    assert.fail(`agents/ references unknown roles: ${detail}`);
  }
});

test("every role reference in assets/rules/**/*.{md,mdc} points to a real role", async () => {
  const rulesDir = resolve(pluginRoot, "assets/rules");
  const refs = await collectRefs(
    rulesDir,
    (n) => n.endsWith(".md") || n.endsWith(".mdc"),
    "default",
  );
  const unknown = [...refs.keys()].filter((n) => !known.has(n));
  if (unknown.length > 0) {
    const detail = unknown.map((u) => `${u} at ${refs.get(u)[0]}`).join("; ");
    assert.fail(`assets/rules references unknown roles: ${detail}`);
  }
});

test("every role / paradius_dispatch string in tests/**/*.mjs points to a real role", async () => {
  const testsDir = resolve(pluginRoot, "tests");
  const refs = await collectRefs(testsDir, (n) => n.endsWith(".mjs"), "default");
  const ALLOW = new Set([
    "main",
    "coordinator",
    "made-up-role",
    "nonexistent",
    "any-role",
    "invalid",
    "unknown-role",
    "not-a-real-role",
    "fake",
    "nope",
    "assistant",
    "user",
    "notexist",
    "no-such-role",
    "shell",
  ]);
  const unknown = [...refs.keys()].filter((n) => !known.has(n) && !ALLOW.has(n));
  if (unknown.length > 0) {
    const detail = unknown.map((u) => `${u} at ${refs.get(u)[0]}`).join("; ");
    assert.fail(`tests/ references unknown roles: ${detail}`);
  }
});

test("every role reference in assets/docs/paradius/**/*.md points to a real role", async () => {
  const docsDir = resolve(pluginRoot, "assets/docs/paradius");
  try {
    await stat(docsDir);
  } catch {
    return;
  }
  const refs = await collectRefs(docsDir, (n) => n.endsWith(".md"), "docs");
  const unknown = [...refs.keys()].filter((n) => !known.has(n));
  if (unknown.length > 0) {
    const detail = unknown.map((u) => `${u} at ${refs.get(u)[0]}`).join("; ");
    assert.fail(`assets/docs/paradius references unknown roles: ${detail}`);
  }
});
