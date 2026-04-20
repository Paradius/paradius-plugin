#!/usr/bin/env node
/**
 * Measure agent --print cold-start latency + content quality for claude-4.6-sonnet-*
 * aliases to confirm they work end-to-end via the --print pathway.
 */
import { spawn } from "node:child_process";

const CASES = [
  { model: "composer-2-fast", name: "composer-2-fast (baseline)" },
  { model: "composer-2", name: "composer-2 (v2 target — UNVERIFIED)" },
  { model: "gpt-5-mini", name: "gpt-5-mini (baseline)" },
  { model: "claude-4.6-sonnet-medium-thinking", name: "Sonnet 4.6 (target)" },
  { model: "claude-4.5-sonnet-thinking", name: "Sonnet 4.5 light (v2 fallback — UNVERIFIED)" },
  { model: "claude-opus-4-7-thinking-high", name: "Opus 4.7 (target)" },
];

function runPrint(model, prompt) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const proc = spawn("agent", ["--print", "--model", model, "--mode", "ask", "--force", prompt], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (b) => {
      stdout += b.toString("utf8");
    });
    proc.stderr.on("data", (b) => {
      stderr += b.toString("utf8");
    });
    proc.on("exit", (code) => {
      const elapsedMs = Date.now() - t0;
      resolve({ code, elapsedMs, stdout: stdout.trim(), stderr: stderr.trim() });
    });
    proc.on("error", (err) =>
      resolve({ code: -1, elapsedMs: Date.now() - t0, stdout, stderr: String(err) }),
    );
  });
}

function jlog(type, payload = {}) {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), type, ...payload })}\n`);
}

async function main() {
  jlog("suite-start");
  for (const c of CASES) {
    jlog("case-start", c);
    const res = await runPrint(
      c.model,
      "Reply with exactly the 5 characters: HELLO. Nothing before or after.",
    );
    const ok =
      res.code === 0 && /HELLO/.test(res.stdout) && !/error|not valid|not found/i.test(res.stdout);
    jlog("case-end", {
      ...c,
      ok,
      code: res.code,
      elapsedMs: res.elapsedMs,
      stdoutHead: res.stdout.slice(0, 200),
      stderrHead: res.stderr.slice(0, 200),
    });
  }
  jlog("suite-end");
}

main().catch((err) => {
  jlog("fatal", { error: err?.stack ?? String(err) });
  process.exitCode = 1;
});
