import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { EXCLUDE_FILES, copyPlugin, setExecutableBits } from "../../scripts/lib/copy-plugin.mjs";
import { resolveInstallDestDir } from "../../scripts/lib/install-dest.mjs";

describe("copyPlugin", () => {
  let root;
  let sourceDir;
  let destDir;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-copy-"));
    sourceDir = join(root, "source");
    destDir = join(root, "dest");
    await mkdir(sourceDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("fresh copy excludes dirs and copies dist/assets/.cursor-plugin", async () => {
    await mkdir(join(sourceDir, "dist"), { recursive: true });
    await writeFile(join(sourceDir, "dist", "a.mjs"), "a", "utf8");
    await mkdir(join(sourceDir, "assets"), { recursive: true });
    await writeFile(join(sourceDir, "assets", "foo.json"), "{}", "utf8");
    await mkdir(join(sourceDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(sourceDir, ".cursor-plugin", "plugin.json"), "{}", "utf8");
    await mkdir(join(sourceDir, "node_modules", "x"), { recursive: true });
    await writeFile(join(sourceDir, "node_modules", "x", "p.js"), "1", "utf8");
    await mkdir(join(sourceDir, ".git"), { recursive: true });
    await writeFile(join(sourceDir, ".git", "HEAD"), "ref: refs/heads/main\n", "utf8");

    await copyPlugin({ sourceDir, destDir });

    await readFile(join(destDir, "dist", "a.mjs"), "utf8");
    await readFile(join(destDir, ".cursor-plugin", "plugin.json"), "utf8");
    await readFile(join(destDir, "assets", "foo.json"), "utf8");
    await assert.rejects(readFile(join(destDir, "node_modules", "x", "p.js")));
    await assert.rejects(readFile(join(destDir, ".git", "HEAD")));
  });

  it("overwrite replaces mutated .cursor-plugin/plugin.json", async () => {
    await mkdir(join(sourceDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(sourceDir, ".cursor-plugin", "plugin.json"), "SOURCE", "utf8");
    await mkdir(destDir, { recursive: true });
    await mkdir(join(destDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(destDir, ".cursor-plugin", "plugin.json"), "DEST", "utf8");
    await copyPlugin({ sourceDir, destDir });
    assert.equal(await readFile(join(destDir, ".cursor-plugin", "plugin.json"), "utf8"), "SOURCE");
  });

  it("orphan cleanup removes files gone from source", async () => {
    await writeFile(join(sourceDir, "keep.txt"), "k", "utf8");
    await writeFile(join(sourceDir, "gone.txt"), "g", "utf8");
    await copyPlugin({ sourceDir, destDir });
    await rm(join(sourceDir, "gone.txt"));
    const r = await copyPlugin({ sourceDir, destDir });
    await readFile(join(destDir, "keep.txt"), "utf8");
    await assert.rejects(readFile(join(destDir, "gone.txt")));
    assert.ok(r.removed >= 1);
  });

  it("root tsconfig.json excluded; nested assets file kept", async () => {
    await writeFile(join(sourceDir, "tsconfig.json"), "{}", "utf8");
    await mkdir(join(sourceDir, "assets"), { recursive: true });
    await writeFile(join(sourceDir, "assets", "nested.json"), "[]", "utf8");
    await mkdir(join(sourceDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(sourceDir, ".cursor-plugin", "plugin.json"), "{}", "utf8");
    await copyPlugin({ sourceDir, destDir });
    await assert.rejects(readFile(join(destDir, "tsconfig.json")));
    assert.equal(await readFile(join(destDir, "assets", "nested.json"), "utf8"), "[]");
  });

  it("hidden dotfile at root is copied", async () => {
    await writeFile(join(sourceDir, ".cursor-rules-secret"), "x", "utf8");
    await mkdir(join(sourceDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(sourceDir, ".cursor-plugin", "plugin.json"), "{}", "utf8");
    await copyPlugin({ sourceDir, destDir });
    assert.equal(await readFile(join(destDir, ".cursor-rules-secret"), "utf8"), "x");
  });

  it("orphan cleanup leaves empty ancestor directories removable (no EISDIR)", async () => {
    // Regression for Bug 13 variant: when orphan files live deep inside a dir
    // that source does not mirror, removeEmptyDirs must be able to drop the
    // now-empty dirs without tripping ERR_FS_EISDIR on Node 22's rm() impl.
    await mkdir(join(sourceDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(sourceDir, ".cursor-plugin", "plugin.json"), "{}", "utf8");
    await mkdir(destDir, { recursive: true });
    await mkdir(join(destDir, ".cursor", "docs", "paradius", "design-patterns"), {
      recursive: true,
    });
    await writeFile(
      join(destDir, ".cursor", "docs", "paradius", "design-patterns", "stray.md"),
      "# gone",
      "utf8",
    );

    await copyPlugin({ sourceDir, destDir });

    await assert.rejects(stat(join(destDir, ".cursor", "docs", "paradius", "design-patterns")));
    await assert.rejects(stat(join(destDir, ".cursor")));
  });

  it("second copy is idempotent with zero removals", async () => {
    await mkdir(join(sourceDir, ".cursor-plugin"), { recursive: true });
    await writeFile(join(sourceDir, ".cursor-plugin", "plugin.json"), "{}", "utf8");
    await mkdir(join(sourceDir, "dist"), { recursive: true });
    await writeFile(join(sourceDir, "dist", "x.mjs"), "1", "utf8");
    await copyPlugin({ sourceDir, destDir });
    const second = await copyPlugin({ sourceDir, destDir });
    assert.equal(second.removed, 0);
  });

  it("resolveInstallDestDir respects PARADIUS_INSTALL_DIR", () => {
    const key = "PARADIUS_INSTALL_DIR";
    const prev = process.env[key];
    const target = join(root, "override-dest");
    process.env[key] = target;
    try {
      assert.equal(resolveInstallDestDir(), target);
    } finally {
      if (prev === undefined) {
        Reflect.deleteProperty(process.env, key);
      } else {
        process.env[key] = prev;
      }
    }
    if (prev === undefined) {
      const fallback = resolveInstallDestDir();
      assert.ok(fallback.includes("paradius-cursor-plugin"));
    }
  });
});

describe("setExecutableBits", () => {
  it("no-op on win32 or chmod dist mjs on POSIX", async () => {
    const root = await mkdtemp(join(tmpdir(), "paradius-chmod-"));
    const dest = join(root, "d");
    await mkdir(join(dest, "dist", "sub"), { recursive: true });
    await writeFile(join(dest, "dist", "sub", "a.mjs"), "#!/usr/bin/env node\n", "utf8");
    try {
      await setExecutableBits(dest);
      if (process.platform === "win32") {
        assert.ok(true);
        return;
      }
      const st = await stat(join(dest, "dist", "sub", "a.mjs"));
      assert.equal((st.mode & 0o111) !== 0, true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("EXCLUDE_FILES contract", () => {
  it("contains expected root excludes", () => {
    assert.ok(EXCLUDE_FILES.has("tsconfig.json"));
  });
});
