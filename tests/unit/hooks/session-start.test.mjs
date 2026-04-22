import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { installIsolatedParadiusRegistry } from "../../helpers/isolated-paradius-home.mjs";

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
  let registry;
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), "sess-"));
    registry = await installIsolatedParadiusRegistry();
  });
  afterEach(async () => {
    await registry.restore();
    await rm(cwd, { recursive: true, force: true });
  });

  it("emits env + additional_context and creates per-session budget file", async () => {
    const { code, out } = await runHook(
      { session_id: "test-sess" },
      { PARADIUS_CWD: cwd, PARADIUS_PROFILE: "core" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.equal(parsed.env.PARADIUS_ACTIVE_PROFILE, "core");
    assert.equal(parsed.env.PARADIUS_SESSION_ID, "test-sess");
    assert.equal(parsed.env.PARADIUS_DOCS_PATH, join(cwd, ".cursor/docs/paradius"));
    assert.match(parsed.additional_context, /\[PARADIUS_ACTIVE\]/);
    const bud = JSON.parse(
      await readFile(join(cwd, ".cursor-session/budget/test-sess.json"), "utf8"),
    );
    assert.equal(bud.session_id, "test-sess");
  });

  it("logs profileSource auto in NDJSON when profile is auto-detected", async () => {
    await writeFile(join(cwd, ".simplrc"), "");
    const env = {
      ...process.env,
      PARADIUS_CWD: cwd,
      PARADIUS_SESSION_ID: "ndjson-auto-test",
      PARADIUS_PROFILE: undefined,
      PARADIUS_ACTIVE_PROFILE: undefined,
    };
    const { code } = await runHook({ session_id: "ndjson-auto-test" }, env);
    assert.equal(code, 0);
    const logPath = join(cwd, ".cursor-session", "logs-test", "paradius.ndjson");
    const logText = await readFile(logPath, "utf8");
    const lines = logText
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    // session-start may emit multiple NDJSON lines per invocation (scaffold
    // bootstrap, docs sweep, then the main summary). The profile/profileSource
    // fields only appear on the main summary line; filter explicitly.
    const sessionStart = lines.find(
      (j) =>
        (j.event === "hook.sessionStart" || j.hook === "session-start") &&
        typeof j.profileSource === "string",
    );
    assert.ok(sessionStart, "expected hook.sessionStart line with profileSource");
    assert.equal(sessionStart.profileSource, "auto");
    assert.equal(sessionStart.profile, "simpl");
  });

  it("emits PARADIUS_SUBPROJECTS block listing detected Flutter/Kotlin submodules", async () => {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(join(cwd, "flo"), { recursive: true });
    await writeFile(join(cwd, "flo", "pubspec.yaml"), "name: flo\n");
    await mkdir(join(cwd, "rest-gateway-comms"), { recursive: true });
    await writeFile(
      join(cwd, "rest-gateway-comms", "build.gradle.kts"),
      'plugins { kotlin("jvm"); kotlin("plugin.spring") }\n',
    );
    const { code, out } = await runHook(
      { session_id: "subprojects-test" },
      { PARADIUS_CWD: cwd, PARADIUS_PROFILE: "core" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.match(parsed.additional_context, /\[PARADIUS_SUBPROJECTS\]/);
    assert.match(parsed.additional_context, new RegExp(`flo — ${join(cwd, "flo")}`));
    assert.match(
      parsed.additional_context,
      new RegExp(`rest-gateway-comms — ${join(cwd, "rest-gateway-comms")}`),
    );
    assert.match(parsed.additional_context, /Pass subproject_cwd=/);
  });

  it("omits PARADIUS_SUBPROJECTS block when no submodules are detected", async () => {
    const { code, out } = await runHook(
      { session_id: "no-subprojects" },
      { PARADIUS_CWD: cwd, PARADIUS_PROFILE: "core" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.doesNotMatch(parsed.additional_context, /\[PARADIUS_SUBPROJECTS\]/);
  });

  it("banner includes precompletion line for a Flutter pubspec workspace", async () => {
    await writeFile(join(cwd, "pubspec.yaml"), "name: demo\nflutter:\n  sdk: flutter\n");
    const { code, out } = await runHook(
      { session_id: "precomp-flutter" },
      { PARADIUS_CWD: cwd, PARADIUS_PROFILE: "core" },
    );
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.match(parsed.additional_context, /precompletion: flutter test \(auto\)/);
  });
});
