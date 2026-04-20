import { type ChildProcess, type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { createInterface } from "node:readline";
import type { Logger } from "../lib/logger.js";
import { type PrintRunInput, PrintStreamEventSchema } from "./print-types.js";
import { appendRecordRow, normalizeRunInput } from "./record.js";
import { replayPrintRun } from "./replay.js";
import { trackChild } from "./spawn.js";

export class PrintRemoteError extends Error {
  readonly code = "PRINT_ERROR" as const;
  constructor(
    message: string,
    public readonly stderr?: string,
  ) {
    super(message);
    this.name = "PrintRemoteError";
  }
}

export interface PrintClientOptions {
  cwd: string;
  logger: Logger;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
}

export type { PrintRunInput } from "./print-types.js";

const CLOSE_TIMEOUT_MS = 2_000;

/** Best-effort signal; detached children or races can make kill() throw EACCES/EPERM/ESRCH. */
function safeKill(ch: ChildProcess, signal: NodeJS.Signals): void {
  try {
    if (ch.exitCode !== null) return;
    ch.kill(signal);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ESRCH" || code === "EACCES" || code === "EPERM") return;
    throw err;
  }
}

export class PrintClient extends EventEmitter {
  private child?: ChildProcessWithoutNullStreams;
  private killTimer?: NodeJS.Timeout;
  readonly opts: Required<Pick<PrintClientOptions, "cwd" | "command" | "args">> &
    Pick<PrintClientOptions, "env" | "logger">;

  constructor(opts: PrintClientOptions) {
    super();
    this.opts = {
      cwd: opts.cwd,
      logger: opts.logger,
      env: opts.env,
      command: opts.command ?? "agent",
      args: opts.args ?? [],
    };
  }

  async run(input: PrintRunInput): Promise<void> {
    const replayPath = process.env.PARADIUS_REPLAY?.trim();
    if (replayPath) {
      await replayPrintRun(this, replayPath, input);
      return;
    }
    const useDefaultArgv = this.opts.args.length === 0;
    const argv = useDefaultArgv
      ? [
          "--print",
          "--output-format",
          "stream-json",
          "--stream-partial-output",
          "--force",
          "--trust",
          "--workspace",
          this.opts.cwd,
        ]
      : [...this.opts.args];
    if (useDefaultArgv) {
      if (input.mode) argv.push("--mode", input.mode);
      argv.push("--model", input.model);
      argv.push(input.prompt);
    }
    const recordPath = process.env.PARADIUS_RECORD?.trim();
    if (recordPath) {
      appendRecordRow(recordPath, {
        dir: "tx",
        ts: new Date().toISOString(),
        kind: "run",
        input: normalizeRunInput(input),
        argv,
      });
    }
    const child = spawn(this.opts.command, argv, {
      cwd: this.opts.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...this.opts.env },
      detached: true,
    }) as ChildProcessWithoutNullStreams;
    trackChild(child);
    this.child = child;
    let sawResult = false;
    const stderrBuf: string[] = [];
    const stdout = createInterface({ input: child.stdout, crlfDelay: Number.POSITIVE_INFINITY });
    const stderrRl = createInterface({ input: child.stderr, crlfDelay: Number.POSITIVE_INFINITY });
    stdout.on("line", (line) => {
      try {
        if (recordPath) {
          appendRecordRow(recordPath, {
            dir: "rx",
            ts: new Date().toISOString(),
            line,
          });
        }
        const parsed = PrintStreamEventSchema.safeParse(JSON.parse(line));
        if (!parsed.success) {
          this.opts.logger.debug("schema-skip", { line: line.slice(0, 120) });
          return;
        }
        if (parsed.data.type === "result") sawResult = true;
        this.emit("event", parsed.data);
      } catch {
        this.opts.logger.debug("parse-skip", { line: line.slice(0, 120) });
      }
    });
    stderrRl.on("line", (line) => {
      if (!line.trim()) return;
      stderrBuf.push(line);
      this.opts.logger.error("agent-stderr", { line });
    });
    try {
      await new Promise<void>((resolve, reject) => {
        child.once("error", (err) => {
          reject(
            (err as NodeJS.ErrnoException).code === "ENOENT"
              ? new Error("agent CLI not found; run 'agent login' first")
              : err instanceof Error
                ? err
                : new Error(String(err)),
          );
        });
        child.once("exit", (code, signal) => {
          this.emit("exit", { code, signal });
          const stderr = stderrBuf.join("\n");
          if (code !== 0) {
            reject(
              new PrintRemoteError(`agent exited ${String(code)} signal ${String(signal)}`, stderr),
            );
            return;
          }
          if (!sawResult)
            reject(new PrintRemoteError("agent exited without terminal result", stderr));
          else resolve();
        });
      });
    } finally {
      stdout.close();
      stderrRl.close();
    }
  }

  kill(): void {
    const ch = this.child;
    if (!ch || ch.exitCode !== null) return;
    safeKill(ch, "SIGTERM");
    this.killTimer = setTimeout(() => {
      safeKill(ch, "SIGKILL");
    }, CLOSE_TIMEOUT_MS);
    ch.once("exit", () => {
      if (this.killTimer) clearTimeout(this.killTimer);
      this.killTimer = undefined;
    });
  }
}
