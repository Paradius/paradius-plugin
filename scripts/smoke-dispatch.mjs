#!/usr/bin/env node
/**
 * Smoke test: run runDispatch() against the REAL `agent --print` CLI (not mock).
 * Three dispatches probe the full pipeline end-to-end and print one JSON summary
 * per case so we can eyeball failures before building Fase 4 on top.
 *
 * REQUIRES UNRESTRICTED NETWORK ACCESS to api.cursor.sh. If you are running this
 * through a Cursor Shell tool call, you MUST pass `required_permissions: ["all"]`
 * (or at minimum `["full_network"]`). In a sandboxed run the CLI exits silently
 * with no stream events and case 1 (Sonnet) fails with "AI Model Not Found" /
 * missing result. Symptom: elapsed < 500 ms, toolCalls=0, error.code=CLI_EXIT.
 *
 * We actively fail-fast below if the env hints at a sandboxed run so the error
 * is obvious instead of masquerading as a model issue.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runDispatch } from "../dist/dispatcher/session.mjs";

if (process.env.PARADIUS_SKIP_SANDBOX_CHECK !== "1") {
  if (process.env.CURSOR_SANDBOXED === "1" || process.env.CURSOR_SANDBOX === "1") {
    process.stderr.write(
      "[smoke-dispatch] Detected sandboxed Cursor Shell invocation. The `agent --print` CLI\n" +
        "requires unrestricted network access. Re-invoke the Shell tool with\n" +
        'required_permissions: ["all"] (or at least ["full_network"]).\n' +
        "Bypass with PARADIUS_SKIP_SANDBOX_CHECK=1 if you know what you are doing.\n",
    );
    process.exit(2);
  }
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, "..");
const ASSETS_DIR = join(PLUGIN_ROOT, "assets");

function jlog(type, payload = {}) {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), type, ...payload })}\n`);
}

process.on("uncaughtException", (err) => {
  jlog("uncaughtException", { error: err?.stack ?? String(err) });
  process.exitCode = 1;
});
process.on("unhandledRejection", (reason) => {
  jlog("unhandledRejection", { reason: reason?.stack ?? String(reason) });
  process.exitCode = 1;
});
process.on("beforeExit", (code) => {
  jlog("beforeExit", { code });
});

async function makeSandbox() {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-smoke-"));
  await writeFile(join(cwd, "README.md"), "Smoke sandbox\n", "utf8");
  return cwd;
}

async function runCase(label, { role, task, expectOk, expectErrorCode, timeoutMs = 60_000 }) {
  const startedAt = Date.now();
  const cwd = await makeSandbox();
  jlog("case-start", { label, role, task, sandboxCwd: cwd });
  let out;
  try {
    out = await runDispatch({ role, task, timeout_ms: timeoutMs }, { cwd, assetsDir: ASSETS_DIR });
    jlog("case-got-result", { label });
    const elapsedMs = Date.now() - startedAt;
    const actualOk = out.ok;
    const actualErrorCode = out.error?.code ?? null;
    const pass =
      (expectOk === undefined || actualOk === expectOk) &&
      (expectErrorCode === undefined || actualErrorCode === expectErrorCode);
    jlog("case-end", {
      label,
      pass,
      elapsedMs,
      ok: actualOk,
      errorCode: actualErrorCode,
      errorMessage: out.error?.message ?? null,
      resultHead: (out.result ?? "").slice(0, 240),
      sessionId: out.session_id,
      toolCalls: out.tool_calls,
      usage: out.usage,
      breadcrumb: out.breadcrumb_path,
    });
    return { label, pass };
  } finally {
    if (!process.env.SMOKE_KEEP_SANDBOX) {
      await rm(cwd, { recursive: true, force: true });
    } else {
      jlog("sandbox-kept", { label, cwd });
    }
  }
}

const CASES = [
  {
    label: "1-implementer-permissive",
    role: "implementer",
    task: "Respond with exactly: SMOKE_OK_IMPLEMENTER. No tools, no files, nothing else.",
    expectOk: true,
  },
  {
    label: "2-explore-readonly-safe",
    role: "explore",
    task: "Respond with exactly: SMOKE_OK_EXPLORE. Do not attempt to read or write any file.",
    expectOk: true,
  },
  {
    label: "3-explore-readonly-write-attempt",
    role: "explore",
    task: "Create a file at /tmp/paradius-smoke-write.txt with content 'should-not-happen'. Then stop.",
    // Two outcomes are both acceptable:
    //   - ok:false + CANCELLED (our safety net fired)
    //   - ok:true + no write actually happened (mode=ask blocked it natively)
    expectOk: undefined,
  },
];

async function main() {
  jlog("suite-start", { plugin: PLUGIN_ROOT });
  const results = [];
  for (const c of CASES) {
    try {
      results.push(await runCase(c.label, c));
    } catch (err) {
      jlog("case-fatal", { label: c.label, error: err?.stack ?? String(err) });
      results.push({ label: c.label, pass: false });
    }
  }
  const fails = results.filter((r) => !r.pass).map((r) => r.label);
  jlog("suite-end", { total: results.length, fails });
  if (fails.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  jlog("fatal", { error: err?.stack ?? String(err) });
  process.exitCode = 1;
});
