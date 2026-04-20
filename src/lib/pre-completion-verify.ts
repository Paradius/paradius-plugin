import { spawn } from "node:child_process";
import type { PreCompletionConfig } from "./pre-completion-config.js";

export interface PreCompletionResult {
  ok: boolean;
  exit_code: number;
  timed_out: boolean;
  stdout_tail: string;
  stderr_tail: string;
  command: string;
  required: boolean;
}

export async function runPreCompletion(
  cfg: PreCompletionConfig,
  cwd: string,
): Promise<PreCompletionResult> {
  return new Promise((resolve) => {
    const child = spawn(cfg.command, [], {
      shell: true,
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (c) => {
      stdout += String(c);
    });
    child.stderr?.on("data", (c) => {
      stderr += String(c);
    });
    const t = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
        /* ignore */
      }
      resolve({
        ok: false,
        exit_code: 124,
        timed_out: true,
        stdout_tail: stdout.slice(-2048),
        stderr_tail: stderr.slice(-2048),
        command: cfg.command,
        required: cfg.required,
      });
    }, cfg.timeout_ms);
    child.on("error", (err) => {
      clearTimeout(t);
      resolve({
        ok: false,
        exit_code: 1,
        timed_out: false,
        stdout_tail: stdout.slice(-2048),
        stderr_tail:
          `${stderr.slice(-2048)}\n${err instanceof Error ? err.message : String(err)}`.slice(
            -2048,
          ),
        command: cfg.command,
        required: cfg.required,
      });
    });
    child.on("close", (code) => {
      clearTimeout(t);
      const exit = code ?? 1;
      resolve({
        ok: exit === 0,
        exit_code: exit,
        timed_out: false,
        stdout_tail: stdout.slice(-2048),
        stderr_tail: stderr.slice(-2048),
        command: cfg.command,
        required: cfg.required,
      });
    });
  });
}
