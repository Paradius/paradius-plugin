import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const FORBIDDEN = "summary.md";
const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, "..", "..");

async function collectFiles(rootDir, extensions) {
  const results = [];
  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === "ENOENT") return;
      throw err;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
        results.push(full);
      }
    }
  }
  await walk(rootDir);
  return results;
}

describe("no ghost summary.md invariant", () => {
  it("no .md file under assets/ mentions summary.md", async () => {
    const files = await collectFiles(join(PLUGIN_ROOT, "assets"), [".md"]);
    const offenders = [];
    for (const file of files) {
      const content = await readFile(file, "utf8");
      if (content.includes(FORBIDDEN)) offenders.push(file);
    }
    assert.deepEqual(
      offenders,
      [],
      `Files under assets/ must not reference '${FORBIDDEN}'. Offenders:\n${offenders.join("\n")}`,
    );
  });

  it("no .ts file under src/ mentions summary.md", async () => {
    const files = await collectFiles(join(PLUGIN_ROOT, "src"), [".ts"]);
    const offenders = [];
    for (const file of files) {
      const content = await readFile(file, "utf8");
      if (content.includes(FORBIDDEN)) offenders.push(file);
    }
    assert.deepEqual(
      offenders,
      [],
      `Files under src/ must not reference '${FORBIDDEN}'. Offenders:\n${offenders.join("\n")}`,
    );
  });
});
