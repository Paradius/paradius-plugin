import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { mkdir as mkdirAsync, readFile, rm as rmAsync, writeFile } from "node:fs/promises";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { installIsolatedParadiusRegistry } from "../helpers/isolated-paradius-home.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FIXTURE_DIR = fileURLToPath(new URL("./fixtures", import.meta.url));

function matchSubset(actual, expected, path = "") {
  if (expected === null || expected === undefined) {
    assert.equal(actual, expected, path);
    return;
  }
  if (typeof expected !== "object" || Array.isArray(expected)) {
    assert.equal(actual, expected, path);
    return;
  }
  for (const k of Object.keys(expected)) {
    const p = path ? `${path}.${k}` : k;
    assert.ok(k in (actual ?? {}), `missing key ${p}`);
    if (expected[k] !== null && typeof expected[k] === "object" && !Array.isArray(expected[k])) {
      matchSubset(actual[k], expected[k], p);
    } else {
      assert.equal(actual[k], expected[k], p);
    }
  }
}

async function runHook(hook, stdin, env, procCwd) {
  const hookPath = join(ROOT, "dist/hooks", `${hook}.mjs`);
  return new Promise((resolve, reject) => {
    const p = spawn("node", [hookPath], {
      env: { ...process.env, ...env },
      cwd: procCwd,
    });
    let out = "";
    let err = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.stderr.on("data", (c) => {
      err += String(c);
    });
    p.on("exit", (code) => resolve({ code: code ?? 1, out, err }));
    p.on("error", reject);
    p.stdin.end(JSON.stringify(stdin));
  });
}

function expandRepeatMacros(value) {
  if (typeof value === "string") {
    return value.replace(/\{\{REPEAT:(.):(\d+)\}\}/g, (_, ch, n) => ch.repeat(Number(n)));
  }
  if (Array.isArray(value)) return value.map(expandRepeatMacros);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = expandRepeatMacros(v);
    return out;
  }
  return value;
}

async function applySetup(cwd, setup) {
  if (!setup?.files?.length) return;
  for (const f of setup.files) {
    const target = join(cwd, f.path);
    await mkdirAsync(dirname(target), { recursive: true });
    const body = typeof f.json === "object" ? JSON.stringify(f.json) : String(f.content ?? "");
    await writeFile(target, body, "utf8");
  }
}

const FIXTURE_FILES = readdirSync(FIXTURE_DIR).filter((f) => f.endsWith(".json"));

describe("hooks smoke (dist fixtures)", () => {
  for (const file of FIXTURE_FILES) {
    const spec = JSON.parse(readFileSync(join(FIXTURE_DIR, file), "utf8"));
    it(spec.name ?? file, async () => {
      const tmp = await mkdtemp(join(tmpdir(), "e2e-hook-"));
      const registry = await installIsolatedParadiusRegistry();
      try {
        await mkdirAsync(join(tmp, ".cursor-session"), { recursive: true });
        await applySetup(tmp, spec.setup);
        const env = {
          ...process.env,
          ...spec.env,
          PARADIUS_CWD: tmp,
          PARADIUS_SESSION_ID: spec.env?.PARADIUS_SESSION_ID ?? "test-e2e",
          PARADIUS_ACTIVE_SESSION_ROOT: registry.root,
        };
        const stdin = expandRepeatMacros(spec.stdin ?? {});
        const { code, out } = await runHook(spec.hook, stdin, env, tmp);
        assert.equal(code, spec.expect?.exitCode ?? 0, `exit code (${file})`);
        if (spec.expect?.stdoutJson !== undefined) {
          const trimmed = out.trim();
          const parsed = trimmed ? JSON.parse(trimmed) : {};
          matchSubset(parsed, spec.expect.stdoutJson);
        }
        if (spec.expect?.stdoutMatch) {
          for (const m of spec.expect.stdoutMatch) {
            assert.match(out, new RegExp(m), `stdout should match ${m}`);
          }
        }
        if (spec.expect?.logEventIncludes) {
          const logPath = join(tmp, ".cursor-session", "logs-test", "paradius.ndjson");
          let logText = "";
          try {
            logText = await readFile(logPath, "utf8");
          } catch {
            assert.fail(`expected log at ${logPath}`);
          }
          const events = logText
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((l) => JSON.parse(l));
          for (const ev of spec.expect.logEventIncludes) {
            assert.ok(
              events.some((e) => e.event === ev),
              `log should include event ${ev}`,
            );
          }
        }
      } finally {
        await registry.restore();
        await rmAsync(tmp, { recursive: true, force: true });
      }
    });
  }
});
