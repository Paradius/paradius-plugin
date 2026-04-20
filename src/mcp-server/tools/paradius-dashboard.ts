import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { atomicWrite } from "../../lib/atomic-write.js";
import { isProcessAlive } from "../../lib/file-lock-payload.js";

export const PARADIUS_DASHBOARD_TOOL = {
  name: "paradius_dashboard",
  description:
    "Start, check, or stop the Paradius analytics dashboard. Use when the user asks to open the dashboard, " +
    "check its status, or stop it. Returns the URL with auth token embedded.",
  inputSchema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["start", "status", "stop"],
        description: "Lifecycle action for the local analytics dashboard.",
      },
      port: {
        type: "number",
        description:
          "TCP port for the dashboard HTTP server (0 = ephemeral). Only used when action is start; ignored otherwise.",
      },
    },
    required: ["action"],
  },
} as const;

const InputSchema = z.object({
  action: z.enum(["start", "status", "stop"]),
  port: z.number().int().min(0).max(65535).optional(),
});

const DashboardFileSchema = z.object({
  pid: z.number().int(),
  url: z.string(),
  port: z.number().int(),
  started_at: z.number(),
  command: z.string(),
});

export type SpawnFn = (
  command: string,
  args?: readonly string[],
  options?: import("node:child_process").SpawnOptions,
) => ChildProcess;

export interface HandleParadiusDashboardDeps {
  spawnFn?: SpawnFn;
  /** URL wait timeout (default 10_000). Tests inject a lower value. */
  urlWaitTimeoutMs?: number;
}

const DASHBOARD_URL_RE = /Dashboard running at (\S+)/;

function dashboardJsonPath(cwd: string): string {
  return join(cwd, ".cursor-session", "dashboard.json");
}

function resolveParadiusMjs(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const sibling = join(here, "paradius.mjs");
  if (existsSync(sibling)) return sibling;
  const twoUp = join(here, "..", "..", "paradius.mjs");
  if (existsSync(twoUp)) return twoUp;
  return sibling;
}

function extractDashboardUrl(buf: string): string | null {
  const m = buf.match(DASHBOARD_URL_RE);
  return m?.[1] ?? null;
}

function portFromDashboardUrl(url: string): number {
  try {
    const u = new URL(url);
    if (u.port !== "") return Number(u.port);
    return u.protocol === "https:" ? 443 : 80;
  } catch {
    return 0;
  }
}

function safeUnlink(path: string): void {
  try {
    unlinkSync(path);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw err;
  }
}

function readDashboardRecord(
  cwd: string,
): { path: string; raw: string; data: z.infer<typeof DashboardFileSchema> } | null {
  const path = dashboardJsonPath(cwd);
  if (!existsSync(path)) return null;
  const raw = readFileSync(path, "utf8");
  let json: unknown;
  try {
    json = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  const parsed = DashboardFileSchema.safeParse(json);
  if (!parsed.success) return null;
  return { path, raw, data: parsed.data };
}

async function waitForDashboardUrl(
  child: ChildProcess,
  timeoutMs: number,
): Promise<{ url: string; log: string } | { timeout: true; log: string }> {
  let out = "";
  let err = "";
  const appendOut = (chunk: Buffer | string): void => {
    out += typeof chunk === "string" ? chunk : chunk.toString("utf8");
  };
  const appendErr = (chunk: Buffer | string): void => {
    err += typeof chunk === "string" ? chunk : chunk.toString("utf8");
  };
  child.stdout?.on("data", appendOut);
  child.stderr?.on("data", appendErr);

  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const url = extractDashboardUrl(out);
    if (url) {
      child.stdout?.off("data", appendOut);
      child.stderr?.off("data", appendErr);
      return { url, log: `${out}${err}` };
    }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  child.stdout?.off("data", appendOut);
  child.stderr?.off("data", appendErr);
  return { timeout: true, log: `${out}${err}` };
}

async function waitForProcessExit(pid: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return !isProcessAlive(pid);
}

export async function handleParadiusDashboard(
  rawArgs: unknown,
  cwd: string = process.cwd(),
  deps: HandleParadiusDashboardDeps = {},
): Promise<Record<string, unknown>> {
  const parsed = InputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return { status: "invalid_input", message: parsed.error.message };
  }
  const { action } = parsed.data;
  const portArg = parsed.data.port ?? 0;

  if (action === "status") {
    const rec = readDashboardRecord(cwd);
    if (!rec) return { status: "not_running" };
    if (!isProcessAlive(rec.data.pid)) {
      safeUnlink(rec.path);
      let previous: unknown;
      try {
        previous = JSON.parse(rec.raw) as unknown;
      } catch {
        previous = rec.raw;
      }
      return { status: "not_running", previous };
    }
    return {
      status: "running",
      url: rec.data.url,
      pid: rec.data.pid,
      port: rec.data.port,
      started_at: rec.data.started_at,
    };
  }

  if (action === "stop") {
    const rec = readDashboardRecord(cwd);
    if (!rec) return { status: "not_running" };
    const pid = rec.data.pid;
    if (isProcessAlive(pid)) {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        /* ignore */
      }
      const exited = await waitForProcessExit(pid, 2000);
      if (!exited && isProcessAlive(pid)) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          /* ignore */
        }
        await waitForProcessExit(pid, 500);
      }
    }
    safeUnlink(rec.path);
    return { status: "stopped", previous_pid: pid };
  }

  /* start */
  const path = dashboardJsonPath(cwd);
  const existing = readDashboardRecord(cwd);
  if (existing && isProcessAlive(existing.data.pid)) {
    return {
      status: "already_running",
      url: existing.data.url,
      pid: existing.data.pid,
      started_at: existing.data.started_at,
    };
  }
  if (existing && !isProcessAlive(existing.data.pid)) {
    safeUnlink(path);
  }

  const spawnFn = deps.spawnFn ?? spawn;
  const paradiusMjs = resolveParadiusMjs();
  const rel = relative(cwd, paradiusMjs);
  const displayScript = rel && !rel.startsWith("..") ? rel : paradiusMjs;
  const argv = [paradiusMjs, "analytics", "--no-open", "--port", String(portArg)];
  const commandStr = [
    "node",
    displayScript,
    "analytics",
    "--no-open",
    "--port",
    String(portArg),
  ].join(" ");

  let child: ChildProcess;
  try {
    child = spawnFn(process.execPath, argv, {
      cwd,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    return {
      status: "start_failed",
      reason: "spawn failed",
      log: err instanceof Error ? err.message : String(err),
    };
  }

  const timeoutMs = deps.urlWaitTimeoutMs ?? 10_000;
  const wait = await waitForDashboardUrl(child, timeoutMs);
  if ("timeout" in wait && wait.timeout) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    if (child.pid != null) {
      try {
        await waitForProcessExit(child.pid, 500);
      } catch {
        /* ignore */
      }
    }
    return {
      status: "start_failed",
      reason: "timeout waiting for URL",
      log: wait.log.slice(-8000),
    };
  }

  const { url } = wait;
  const pid = child.pid;
  if (pid == null) {
    try {
      child.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    return { status: "start_failed", reason: "missing child pid", log: wait.log.slice(-8000) };
  }

  const startedAt = Date.now();
  const port = portFromDashboardUrl(url);
  const payload = {
    pid,
    url,
    port,
    started_at: startedAt,
    command: commandStr,
  };
  await atomicWrite(path, `${JSON.stringify(payload)}\n`);

  child.unref();

  return {
    status: "started",
    url,
    pid,
    port,
    started_at: startedAt,
  };
}
