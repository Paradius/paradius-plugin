import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, it } from "node:test";
import { findCommand } from "../../scripts/lib/find-command.mjs";

describe("paradius doctor helpers", () => {
  it("findCommand resolves when binary is on PATH", async () => {
    if (process.platform === "win32") return;
    const binDir = await mkdtemp(join(tmpdir(), "paradius-path-"));
    const script = join(binDir, "cursor-agent");
    await writeFile(script, "#!/usr/bin/env node\n", "utf8");
    await chmod(script, 0o755);
    const prev = process.env.PATH;
    process.env.PATH = `${binDir}${delimiter}${prev ?? ""}`;
    try {
      const found = findCommand("cursor-agent");
      assert.ok(found);
      assert.equal(found, script);
    } finally {
      process.env.PATH = prev;
      await rm(binDir, { recursive: true, force: true });
    }
  });

  it("findCommand returns null for a name unlikely to exist", () => {
    assert.equal(findCommand("___not_a_real_binary_zz___"), null);
  });
});
