import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/before-mcp-bypass-confirm-tier.mjs", import.meta.url)
  .pathname;

function run(input, env) {
  return new Promise((resolve) => {
    const p = spawn("node", [HOOK], { env: { ...process.env, ...env } });
    let out = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.on("exit", (code) => resolve({ code, out }));
    if (typeof input === "string") {
      p.stdin.end(input);
    } else {
      p.stdin.end(JSON.stringify(input));
    }
  });
}

describe("before-mcp-bypass-confirm-tier", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "bbct-"));
    await mkdir(join(cwd, ".cursor-session"), { recursive: true });
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("denies when PARADIUS_SUBAGENT_SESSION=1", async () => {
    const { code, out } = await run(
      { tool_name: "paradius_bypass_confirm", tool_input: {} },
      { PARADIUS_CWD: cwd, PARADIUS_SUBAGENT_SESSION: "1" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
    assert.match(parsed.user_message, /main chat|subagent/i);
  });

  it("allows when PARADIUS_SUBAGENT_SESSION is unset (main chat)", async () => {
    const { code, out } = await run(
      { tool_name: "paradius_bypass_confirm", tool_input: {} },
      { PARADIUS_CWD: cwd, PARADIUS_SUBAGENT_SESSION: "" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });

  it("allows when PARADIUS_SUBAGENT_SESSION=0", async () => {
    const { code, out } = await run(
      { tool_name: "paradius_bypass_confirm", tool_input: {} },
      { PARADIUS_CWD: cwd, PARADIUS_SUBAGENT_SESSION: "0" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });

  it("exits non-zero on malformed stdin when subagent (failClosed)", async () => {
    const { code, out } = await run("{ not-json", {
      PARADIUS_CWD: cwd,
      PARADIUS_SUBAGENT_SESSION: "1",
    });
    assert.notEqual(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "deny");
    assert.match(parsed.user_message, /failed closed/i);
  });

  it("allows when PARADIUS_PARENT_DISPATCH_ID is set but SUBAGENT_SESSION is absent", async () => {
    const { code, out } = await run(
      { tool_name: "paradius_bypass_confirm", tool_input: {} },
      {
        PARADIUS_CWD: cwd,
        PARADIUS_PARENT_DISPATCH_ID: "parent-123",
        PARADIUS_SUBAGENT_SESSION: "",
      },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.permission, "allow");
  });
});
