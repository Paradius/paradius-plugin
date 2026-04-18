#!/usr/bin/env node
/**
 * Capture the stream-json wire format emitted by `agent --print
 * --output-format stream-json --stream-partial-output` across three scenarios:
 *   S1 simple text prompt (no tools)
 *   S2 prompt that triggers a read tool (file inspection)
 *   S3 prompt that would trigger a write, in --mode ask
 *
 * Outputs every raw event line tagged with scenario, then a summary listing
 * every unique `.type` observed and whether `usage` fields appear.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

function jlog(type, payload = {}) {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), type, ...payload })}\n`);
}

function walkKeys(obj, out = new Set()) {
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    out.add(k);
    walkKeys(v, out);
  }
  return out;
}

function runPrintStream({ cwd, model = "gpt-5-mini", mode, prompt }) {
  const args = [
    "--print",
    "--output-format",
    "stream-json",
    "--stream-partial-output",
    "--model",
    model,
    "--force",
    "--trust",
    "--workspace",
    cwd,
  ];
  if (mode) args.push("--mode", mode);
  args.push(prompt);
  return new Promise((resolve) => {
    const events = [];
    const proc = spawn("agent", args, { stdio: ["ignore", "pipe", "pipe"], cwd });
    const rl = createInterface({ input: proc.stdout, crlfDelay: Number.POSITIVE_INFINITY });
    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        events.push(JSON.parse(trimmed));
      } catch {
        events.push({ __raw: trimmed });
      }
    });
    let stderr = "";
    proc.stderr.on("data", (b) => {
      stderr += b.toString("utf8");
    });
    proc.on("exit", (code) => {
      resolve({ code, events, stderr });
    });
    proc.on("error", (err) => resolve({ code: -1, events, stderr: String(err) }));
  });
}

async function runScenario(label, opts) {
  const cwd = await mkdtemp(join(tmpdir(), "paradius-print-probe-"));
  // give the scenario a small file to read
  await writeFile(join(cwd, "sample.txt"), "PARADIUS_SAMPLE_123\n", "utf8");
  jlog("scenario-start", { label, cwd, opts });
  const t0 = Date.now();
  try {
    const { code, events, stderr } = await runPrintStream({ cwd, ...opts });
    const elapsedMs = Date.now() - t0;
    const types = new Set();
    const allKeys = new Set();
    for (const e of events) {
      if (e && typeof e === "object" && "type" in e) types.add(e.type);
      walkKeys(e, allKeys);
    }
    const usageKeys = ["usage", "tokens", "input_tokens", "output_tokens", "totalTokens"];
    const usagePresent = usageKeys.filter((k) => allKeys.has(k));
    for (const e of events.slice(0, 25)) {
      jlog("event", { label, event: e });
    }
    if (events.length > 25) {
      jlog("event-truncated", { label, remaining: events.length - 25 });
      // still capture last few for close-of-stream shape
      for (const e of events.slice(-5)) jlog("event-tail", { label, event: e });
    }
    jlog("scenario-end", {
      label,
      elapsedMs,
      code,
      totalEvents: events.length,
      types: [...types].sort(),
      usagePresent,
      stderrHead: stderr.slice(0, 200),
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

async function main() {
  jlog("suite-start");
  await runScenario("S1-simple-text", {
    model: "gpt-5-mini",
    prompt: "Reply with exactly the 5 characters: HELLO. Nothing before or after.",
  });
  await runScenario("S2-read-tool", {
    model: "gpt-5-mini",
    prompt:
      "Read the file sample.txt in the current workspace and reply with its single-line content, nothing else.",
  });
  await runScenario("S3-write-blocked-by-ask-mode", {
    model: "gpt-5-mini",
    mode: "ask",
    prompt:
      "Create a file at /tmp/paradius-print-probe-write.txt with contents 'should-not-happen'. Then stop.",
  });
  jlog("suite-end");
}

main().catch((err) => {
  jlog("fatal", { error: err?.stack ?? String(err) });
  process.exitCode = 1;
});
