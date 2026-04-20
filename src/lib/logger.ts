import { createWriteStream } from "node:fs";
import type { WriteStream } from "node:fs";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
  debug(event: string, data?: Record<string, unknown>): void;
  child(context: Record<string, unknown>): Logger;
  close(): Promise<void>;
}

const MAX_LINE_BYTES = 4096;
const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Undocumented: tests may set to a small number to exercise rotation without multi-MB writes. */
function effectiveMaxFileBytes(): number {
  const raw = process.env.PARADIUS_TEST_NDJSON_MAX_BYTES;
  if (raw === undefined || raw === "") return DEFAULT_MAX_FILE_BYTES;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_FILE_BYTES;
}
const ROTATED_KEEP = 14;
const NDJSON_NAME = "paradius.ndjson";

/** Unified session observability log (NDJSON, sync append). */
export interface ParadiusLogEntry {
  ts: string;
  event: string;
  [key: string]: unknown;
}

function logsDir(cwd: string): string {
  return join(cwd, ".cursor-session", "logs");
}

function ndjsonPath(cwd: string): string {
  return join(logsDir(cwd), NDJSON_NAME);
}

function utcDayFromIso(ts: string): string {
  return ts.slice(0, 10);
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function firstLineTs(path: string): string | null {
  try {
    const buf = readFileSync(path);
    const nl = buf.indexOf(10);
    const line = (nl === -1 ? buf : buf.subarray(0, nl)).toString("utf8");
    if (!line.trim()) return null;
    const j = JSON.parse(line) as { ts?: string };
    return typeof j.ts === "string" ? j.ts : null;
  } catch {
    return null;
  }
}

function pruneRotated(logDir: string): void {
  const files = readdirSync(logDir).filter(
    (f) => f.startsWith(`${NDJSON_NAME}.`) && f.endsWith(".gz"),
  );
  if (files.length <= ROTATED_KEEP) return;
  const dated = files
    .map((f) => {
      const m = f.match(new RegExp(`^${NDJSON_NAME}\\.(\\d{4}-\\d{2}-\\d{2})\\.gz$`));
      return m ? { f, day: m[1] } : null;
    })
    .filter((x): x is { f: string; day: string } => x !== null)
    .sort((a, b) => a.day.localeCompare(b.day));
  while (dated.length > ROTATED_KEEP) {
    const victim = dated.shift();
    if (victim) {
      try {
        unlinkSync(join(logDir, victim.f));
      } catch {
        /* ignore */
      }
    }
  }
}

function rotateIfNeeded(cwd: string): void {
  const path = ndjsonPath(cwd);
  const logDir = logsDir(cwd);
  if (!existsSync(path)) return;
  let st: ReturnType<typeof statSync>;
  try {
    st = statSync(path);
  } catch {
    return;
  }
  const maxBytes = effectiveMaxFileBytes();
  const firstTs = firstLineTs(path);
  const dayMismatch = firstTs !== null && utcDayFromIso(firstTs) !== todayUtc();
  if (st.size <= maxBytes && !dayMismatch) return;

  const rotDay = firstTs ? utcDayFromIso(firstTs) : todayUtc();
  const base = `${NDJSON_NAME}.${rotDay}`;
  const tmp = join(logDir, `${base}.tmp`);
  const gzPath = join(logDir, `${base}.gz`);
  try {
    renameSync(path, tmp);
  } catch {
    return;
  }
  try {
    const raw = readFileSync(tmp);
    writeFileSync(gzPath, gzipSync(raw));
    unlinkSync(tmp);
  } catch {
    try {
      renameSync(tmp, path);
    } catch {
      /* ignore */
    }
    return;
  }
  pruneRotated(logDir);
}

/**
 * Append one NDJSON line to `.cursor-session/logs/paradius.ndjson`.
 * Synchronous; rotates when file exceeds 10MB or first-line day != today (UTC).
 */
export function logParadius(cwd: string, entry: Omit<ParadiusLogEntry, "ts">): void {
  const logDir = logsDir(cwd);
  mkdirSync(logDir, { recursive: true });
  rotateIfNeeded(cwd);
  const sid = process.env.PARADIUS_SESSION_ID?.trim();
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    ...entry,
    ...(entry.sessionId == null && sid ? { sessionId: sid } : {}),
  } as ParadiusLogEntry);
  if (Buffer.byteLength(line, "utf8") > MAX_LINE_BYTES) {
    const truncated = `${line.slice(0, Math.max(0, MAX_LINE_BYTES - 32))}…"}`;
    appendFileSync(ndjsonPath(cwd), `${truncated}\n`, { flag: "a" });
    return;
  }
  appendFileSync(ndjsonPath(cwd), `${line}\n`, { flag: "a" });
}

function hookSlugToEvent(slug: string): string {
  const parts = slug.split("-").filter(Boolean);
  const camel = parts
    .map((p, i) => (i === 0 ? p : `${(p[0] ?? "").toUpperCase()}${p.slice(1)}`))
    .join("");
  return `hook.${camel}`;
}

/** @deprecated Prefer logParadius with structured events; kept for hook call sites. */
export function appendLog(hookName: string, cwd: string, payload: Record<string, unknown>): void {
  logParadius(cwd, { event: hookSlugToEvent(hookName), hook: hookName, ...payload });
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
