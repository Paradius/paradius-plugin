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
} from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { atomicWrite } from "./atomic-write.js";
import { withFileLock } from "./file-lock.js";
import { fsyncDir } from "./fsync-helper.js";
import { MAX_NDJSON_LINE_BYTES, truncateNdjsonLine } from "./ndjson-truncate.js";

export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
  debug(event: string, data?: Record<string, unknown>): void;
  child(context: Record<string, unknown>): Logger;
  close(): Promise<void>;
}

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

export type ParadiusLogScope = "test" | "prod";

export function resolveLogScope(): ParadiusLogScope {
  const v = process.env.PARADIUS_LOG_SCOPE?.trim().toLowerCase();
  if (v === "test") return "test";
  return "prod";
}

/**
 * NDJSON directory for session logs. `follow-env` uses {@link resolveLogScope};
 * dashboard and production metrics use `prod` explicitly.
 */
export function resolveParadiusNdjsonDir(
  cwd: string,
  mode: "follow-env" | "prod" | "test",
): string {
  const scope: ParadiusLogScope =
    mode === "follow-env" ? resolveLogScope() : mode === "test" ? "test" : "prod";
  const sub = scope === "test" ? "logs-test" : "logs";
  return join(cwd, ".cursor-session", sub);
}

/** Unified session observability log (NDJSON, append under file lock). */
export interface ParadiusLogEntry {
  ts: string;
  event: string;
  [key: string]: unknown;
}

function logsDir(cwd: string): string {
  return resolveParadiusNdjsonDir(cwd, "follow-env");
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

export interface RotateIfNeededOpts {
  /** When true, rotate whenever the active NDJSON file exists (test hook). */
  force?: boolean;
}

/**
 * Regex matching rotation-style tmp files: `paradius.ndjson.YYYY-MM-DD[.N].tmp`.
 * The optional `.N` suffix supports future disambiguation when multiple
 * rotations happen on the same UTC day.
 */
const ROTATION_TMP_RE = new RegExp(`^${NDJSON_NAME}\\.\\d{4}-\\d{2}-\\d{2}(?:\\.\\d+)?\\.tmp$`);

/**
 * Finish any rotation that was interrupted after `renameSync(ndjson → .tmp)`
 * but before `unlinkSync(.tmp)`. Idempotent: safe to call on every rotation
 * pass.
 *
 * - If the target `.gz` already exists → the previous run completed the write;
 *   delete the orphaned `.tmp`.
 * - Otherwise → gzip the `.tmp` into `.gz` atomically, then unlink the `.tmp`.
 *
 * On any failure (I/O, gzip throw) the `.tmp` is left alone. We never delete
 * a `.tmp` whose contents are not already safe on disk as `.gz`.
 */
async function completeOrphanRotations(logDir: string): Promise<void> {
  let entries: string[];
  try {
    entries = readdirSync(logDir);
  } catch {
    return;
  }
  for (const f of entries) {
    if (!ROTATION_TMP_RE.test(f)) continue;
    const tmpPath = join(logDir, f);
    const gzPath = join(logDir, `${f.slice(0, -".tmp".length)}.gz`);
    if (existsSync(gzPath)) {
      try {
        unlinkSync(tmpPath);
      } catch {
        /* ignore — next sweep will retry */
      }
      continue;
    }
    let raw: Buffer;
    try {
      raw = readFileSync(tmpPath);
    } catch {
      continue;
    }
    let gz: Buffer;
    try {
      gz = gzipSync(raw);
    } catch {
      // gzip failed: leave the .tmp alone, do not risk data loss
      continue;
    }
    try {
      await atomicWrite(gzPath, gz);
      unlinkSync(tmpPath);
    } catch {
      // atomicWrite failed or unlink raced; leave .tmp for the next pass
    }
  }
}

async function rotateIfNeeded(cwd: string, opts?: RotateIfNeededOpts): Promise<void> {
  const path = ndjsonPath(cwd);
  const logDir = logsDir(cwd);
  // Always run recovery before the existence check: a crashed previous run
  // may have left `paradius.ndjson.YYYY-MM-DD.tmp` without the active ndjson.
  await completeOrphanRotations(logDir);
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
  if (!opts?.force && st.size <= maxBytes && !dayMismatch) return;

  const rotDay = firstTs ? utcDayFromIso(firstTs) : todayUtc();
  const base = `${NDJSON_NAME}.${rotDay}`;
  const tmp = join(logDir, `${base}.tmp`);
  const gzPath = join(logDir, `${base}.gz`);
  try {
    renameSync(path, tmp);
  } catch {
    return;
  }
  // fsync the directory so the rename survives a crash: otherwise recovery
  // might not see the `.tmp` file on next boot.
  await fsyncDir(logDir);
  let raw: Buffer;
  try {
    raw = readFileSync(tmp);
  } catch {
    try {
      renameSync(tmp, path);
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    await atomicWrite(gzPath, gzipSync(raw));
    unlinkSync(tmp);
  } catch {
    // Leave the .tmp in place so the next rotateIfNeeded call can recover it.
    // Do NOT rename tmp back to `paradius.ndjson` here: a concurrent writer
    // that already appended to a freshly-created `paradius.ndjson` would have
    // its data clobbered by the rename. Recovery via completeOrphanRotations
    // will finish the gzip on the next pass.
    return;
  }
  pruneRotated(logDir);
}

/**
 * Append one NDJSON line to `.cursor-session/logs/paradius.ndjson`.
 * Rotates when file exceeds max size or first-line day != today (UTC), under the same lock as append.
 */
export async function logParadius(cwd: string, entry: Omit<ParadiusLogEntry, "ts">): Promise<void> {
  const logDir = logsDir(cwd);
  mkdirSync(logDir, { recursive: true });
  const sid = process.env.PARADIUS_SESSION_ID?.trim();
  const raw = JSON.stringify({
    ts: new Date().toISOString(),
    ...entry,
    ...(entry.sessionId == null && sid ? { sessionId: sid } : {}),
  } as ParadiusLogEntry);
  const line = truncateNdjsonLine(raw);
  const withNewline = `${line}\n`;
  if (Buffer.byteLength(withNewline, "utf8") > MAX_NDJSON_LINE_BYTES) {
    return;
  }
  const target = ndjsonPath(cwd);
  await withFileLock(
    target,
    async () => {
      await rotateIfNeeded(cwd);
      appendFileSync(target, withNewline, { flag: "a" });
    },
    { maxAttempts: 300, retryMs: 15 },
  );
}

/** @internal Test hook: force rotation while holding the NDJSON lock. */
export async function __triggerRotateForTest(cwd: string): Promise<void> {
  const logDir = logsDir(cwd);
  mkdirSync(logDir, { recursive: true });
  const target = ndjsonPath(cwd);
  await withFileLock(
    target,
    async () => {
      await rotateIfNeeded(cwd, { force: true });
    },
    { maxAttempts: 300, retryMs: 15 },
  );
}

/**
 * @internal Test hook: run orphan rotation recovery without touching the
 * active ndjson file. Not wrapped in withFileLock — callers are expected to
 * provide their own serialization.
 */
export async function __recoverOrphanRotationsForTest(cwd: string): Promise<void> {
  const logDir = logsDir(cwd);
  mkdirSync(logDir, { recursive: true });
  await completeOrphanRotations(logDir);
}

function hookSlugToEvent(slug: string): string {
  const parts = slug.split("-").filter(Boolean);
  const camel = parts
    .map((p, i) => (i === 0 ? p : `${(p[0] ?? "").toUpperCase()}${p.slice(1)}`))
    .join("");
  return `hook.${camel}`;
}

/** Thin wrapper around {@link logParadius} for hook call sites. */
export function appendLog(
  hookName: string,
  cwd: string,
  payload: Record<string, unknown>,
): Promise<void> {
  return logParadius(cwd, { event: hookSlugToEvent(hookName), hook: hookName, ...payload });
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
