import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const BIN = new URL("../../dist/bin/sync-docs.mjs", import.meta.url).pathname;

function run(args, env) {
  return new Promise((resolve) => {
    const p = spawn("node", [BIN, ...args], {
      env: { ...process.env, ...env },
    });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (c) => {
      stdout += String(c);
    });
    p.stderr.on("data", (c) => {
      stderr += String(c);
    });
    p.on("exit", (code) => resolve({ code, stdout, stderr }));
  });
}

async function pathExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

describe("sync-docs CLI — --help", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "sync-docs-help-"));
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("prints usage and exits 0 for --help", async () => {
    const { code, stdout } = await run(["--help"], { PARADIUS_CWD: cwd });
    assert.equal(code, 0);
    assert.match(stdout, /Usage:/);
    assert.match(stdout, /sync-docs/);
  });

  it("prints usage and exits 0 for -h", async () => {
    const { code, stdout } = await run(["-h"], { PARADIUS_CWD: cwd });
    assert.equal(code, 0);
    assert.match(stdout, /Usage:/);
  });

  it("does NOT run sync when --help is passed (no dest dir created)", async () => {
    const { code } = await run(["--help"], { PARADIUS_CWD: cwd });
    assert.equal(code, 0);
    const destCreated = await pathExists(join(cwd, ".cursor/docs/paradius"));
    assert.equal(destCreated, false, ".cursor/docs/paradius must not be created on --help");
    const lockCreated = await pathExists(join(cwd, ".cursor-session"));
    assert.equal(lockCreated, false, ".cursor-session must not be created on --help");
  });

  it("does NOT print a sync summary when --help is passed", async () => {
    const { stdout } = await run(["--help"], { PARADIUS_CWD: cwd });
    assert.doesNotMatch(stdout, /docs sync:/);
  });
});
