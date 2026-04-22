import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * @typedef {'pass' | 'fail' | 'unknown' | 'skipped'} ProbeStatus
 *
 * @typedef {Object} ProbeResult
 * @property {string}   id          - stable probe slug, e.g. "dispatch-args-shape"
 * @property {string}   title
 * @property {'P0'|'P1'|'P2'} severity
 * @property {ProbeStatus}   status
 * @property {string}   summary     - single-line result
 * @property {Record<string, unknown>} evidence
 * @property {string}   nextStep    - short actionable hint
 *
 * @typedef {Object} ProbeContext
 * @property {string}   pluginRoot   - absolute path to the plugin repo root
 * @property {string}   distDir      - absolute path to `<pluginRoot>/dist`
 * @property {string}   installDir   - absolute path to the installed mirror
 * @property {string}   sandboxRoot  - absolute path to a per-run tmpdir reserved for probes
 * @property {(name: string) => Promise<string>} sandboxChild - creates a fresh child sandbox dir
 */

export const PLUGIN_ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

export async function makeSandbox() {
  const root = await mkdtemp(join(tmpdir(), "paradius-diagnose-"));
  return {
    root,
    async cleanup() {
      await rm(root, { recursive: true, force: true });
    },
    async child(name) {
      const dir = join(root, name);
      await mkdir(dir, { recursive: true });
      return dir;
    },
  };
}

/**
 * Spawn a built hook as a subprocess. Returns stdout, stderr, and parsed stdout JSON when possible.
 * `distDir` defaults to `<PLUGIN_ROOT>/dist` so probes exercise the dev build.
 *
 * @param {Object} opts
 * @param {string} opts.hook        - hook slug, e.g. "session-start"
 * @param {unknown} [opts.stdin]    - value to JSON-stringify and pipe to stdin
 * @param {Record<string,string>} [opts.env]
 * @param {string} [opts.cwd]
 * @param {string} [opts.distDir]
 * @param {number} [opts.timeoutMs]
 */
export async function spawnHook(opts) {
  const distDir = opts.distDir ?? join(PLUGIN_ROOT, "dist");
  const bin = join(distDir, "hooks", `${opts.hook}.mjs`);
  const timeoutMs = opts.timeoutMs ?? 15_000;

  // Sandbox the process-wide registries the hook may touch. Without this,
  // spawning `session-start` stomps the user's real
  // `$HOME/.paradius/active-session.json` (and bypass dir), because those
  // paths default to `$HOME/.paradius/`. Probes can still point them at a
  // specific location by setting the env vars explicitly in `opts.env`.
  const sandboxDefaults = {};
  if (!(opts.env && "PARADIUS_ACTIVE_SESSION_ROOT" in opts.env)) {
    sandboxDefaults.PARADIUS_ACTIVE_SESSION_ROOT = await mkdtemp(
      join(tmpdir(), "paradius-probe-asr-"),
    );
  }
  if (!(opts.env && "PARADIUS_BYPASS_ROOT" in opts.env)) {
    sandboxDefaults.PARADIUS_BYPASS_ROOT = await mkdtemp(join(tmpdir(), "paradius-probe-br-"));
  }

  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [bin], {
      cwd: opts.cwd ?? opts.env?.PARADIUS_CWD ?? process.cwd(),
      env: { ...process.env, ...sandboxDefaults, ...(opts.env ?? {}) },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectPromise(new Error(`spawnHook(${opts.hook}) timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (c) => stdoutChunks.push(c));
    child.stderr.on("data", (c) => stderrChunks.push(c));
    child.on("error", (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString("utf8");
      const stderr = Buffer.concat(stderrChunks).toString("utf8");
      let json = null;
      try {
        json = JSON.parse(stdout.trim());
      } catch {
        /* stdout may contain multiple lines or non-JSON; caller handles fallback */
      }
      resolvePromise({ code, signal, stdout, stderr, json });
    });

    if (opts.stdin !== undefined) {
      child.stdin.end(typeof opts.stdin === "string" ? opts.stdin : JSON.stringify(opts.stdin));
    } else {
      child.stdin.end();
    }
  });
}

/**
 * Read `<cwd>/.cursor-session/logs/paradius.ndjson` and return parsed entries.
 * Returns empty array when the file is missing.
 */
export async function readParadiusLog(cwd) {
  const path = join(cwd, ".cursor-session", "logs", "paradius.ndjson");
  let raw;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === "ENOENT") return [];
    throw err;
  }
  const out = [];
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    try {
      out.push(JSON.parse(t));
    } catch {
      /* skip malformed lines — not our concern here */
    }
  }
  return out;
}

/**
 * Find the most recent log entry matching `match(entry) === true`.
 * Returns null if nothing matches.
 */
export function lastLogEntry(entries, match) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (match(entries[i])) return entries[i];
  }
  return null;
}

/**
 * Shorthand to build a ProbeResult with sane defaults.
 *
 * @param {Partial<ProbeResult> & { id: string, title: string, severity: 'P0'|'P1'|'P2' }} r
 * @returns {ProbeResult}
 */
export function result(r) {
  return {
    status: "unknown",
    summary: "",
    evidence: {},
    nextStep: "",
    ...r,
  };
}

export async function writeScratch(path, data) {
  await mkdir(join(path, ".."), { recursive: true }).catch(() => {});
  await writeFile(path, typeof data === "string" ? data : JSON.stringify(data, null, 2), "utf8");
}

/**
 * Asserts that `<distDir>/hooks/<hook>.mjs` exists. Throws with an actionable message if missing,
 * so probes can catch and return `status: "skipped"`.
 */
export async function assertHookBuilt(hook, distDir = join(PLUGIN_ROOT, "dist")) {
  const bin = join(distDir, "hooks", `${hook}.mjs`);
  try {
    await readFile(bin);
  } catch {
    throw new Error(`dist/hooks/${hook}.mjs not found — run \`pnpm build\` first`);
  }
}
