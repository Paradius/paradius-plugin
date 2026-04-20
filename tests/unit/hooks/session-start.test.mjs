import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/session-start.mjs", import.meta.url).pathname;

function runHook(input, env) {
  return new Promise((resolve, reject) => {
    const proc = spawn("node", [HOOK], { env: { ...process.env, ...env } });
    let out = "";
    let err = "";
    proc.stdout.on("data", (c) => {
      out += String(c);
    });
    proc.stderr.on("data", (c) => {
      err += String(c);
    });
    proc.on("exit", (code) => resolve({ code, out, err }));
    proc.on("error", reject);
    proc.stdin.end(JSON.stringify(input));
  });
}

describe("session-start hook", () => {
  let cwd;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "sess-"));
  });
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("emits env + additional_context and creates per-session budget file", async () => {
    const { code, out } = await runHook(
      { session_id: "test-sess" },
      { PARADIUS_CWD: cwd, PARADIUS_PROFILE: "core" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.env.ACTIVE_PROFILE, "core");
    assert.equal(parsed.env.PARADIUS_SESSION_ID, "test-sess");
    assert.equal(parsed.env.PARADIUS_DOCS_PATH, join(cwd, ".cursor/docs/paradius"));
    assert.match(parsed.additional_context, /\[PARADIUS_ACTIVE\]/);
    const bud = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget/test-sess.json"), "utf8"),
    );
    assert.equal(bud.session_id, "test-sess");
  });
});
