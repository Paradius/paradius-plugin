import { createWriteStream } from "node:fs";
import type { WriteStream } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
  debug(event: string, data?: Record<string, unknown>): void;
  child(context: Record<string, unknown>): Logger;
  close(): Promise<void>;
}

function makeLogger(stream: WriteStream, context: Record<string, unknown>): Logger {
  const write = (
    level: "info" | "error" | "debug",
    event: string,
    data?: Record<string, unknown>,
  ): void => {
    const entry = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      event,
      ...context,
      ...data,
    });
    stream.write(`${entry}\n`);
  };
  return {
    info: (event, data) => write("info", event, data),
    error: (event, data) => write("error", event, data),
    debug: (event, data) => write("debug", event, data),
    child: (ctx) => makeLogger(stream, { ...context, ...ctx }),
    close: () =>
      new Promise<void>((resolve) => {
        stream.once("finish", resolve);
        stream.end();
      }),
  };
}

export async function createLogger(opts: { sessionId: string; logDir: string }): Promise<Logger> {
  await mkdir(opts.logDir, { recursive: true });
  const stream = createWriteStream(join(opts.logDir, `dispatcher-${opts.sessionId}.log`), {
    flags: "a",
  });
  return makeLogger(stream, { sessionId: opts.sessionId });
}

/** JSON-lines log for IDE hooks under `.cursor-session/logs/hooks-<name>.log`. */
export async function appendLog(
  hookName: string,
  cwd: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const logDir = join(cwd, ".cursor-session", "logs");
  await mkdir(logDir, { recursive: true });
  const entry = JSON.stringify({
    ts: new Date().toISOString(),
    hook: hookName,
    ...payload,
  });
  await appendFile(join(logDir, `hooks-${hookName}.log`), `${entry}\n`);
}
