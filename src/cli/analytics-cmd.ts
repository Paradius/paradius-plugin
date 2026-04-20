import { spawn } from "node:child_process";

import { createDashboardServer } from "../dashboard/server.js";

export interface AnalyticsMainHooks {
  /** When resolved, closes the server and ends `analyticsMain` (for tests). */
  stopWhen?: Promise<void>;
}

function printUsage(): void {
  process.stdout.write(
    "usage: paradius analytics [--port <n>] [--no-open] [--from <iso>] [--to <iso>]\n",
  );
}

function parsePort(raw: string | undefined, env: NodeJS.ProcessEnv): number | { error: string } {
  if (raw == null || raw === "") {
    const e = env.PARADIUS_DASHBOARD_PORT;
    if (e == null || e === "") return 0;
    const n = Number.parseInt(e, 10);
    if (!Number.isFinite(n) || n < 0 || n > 65535) return { error: "invalid PARADIUS_DASHBOARD_PORT" };
    return n;
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0 || n > 65535) return { error: "invalid --port" };
  return n;
}

function openBrowser(url: string): void {
  const u = url;
  try {
    if (process.platform === "darwin") {
      spawn("open", [u], { stdio: "ignore", detached: true }).unref();
    } else if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", u], { stdio: "ignore", detached: true }).unref();
    } else {
      spawn("xdg-open", [u], { stdio: "ignore", detached: true }).unref();
    }
  } catch {
    /* user can open manually */
  }
}

export async function analyticsMain(
  argv: string[],
  env: NodeJS.ProcessEnv,
  hooks?: AnalyticsMainHooks,
): Promise<number> {
  let i = 0;
  let portFlag: string | undefined;
  let noOpen = false;
  while (i < argv.length) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      printUsage();
      return 0;
    }
    if (a === "--no-open") {
      noOpen = true;
      i += 1;
      continue;
    }
    if (a === "--port") {
      const v = argv[i + 1];
      if (v == null || v.startsWith("--")) {
        process.stderr.write("paradius analytics: --port requires a value\n");
        return 1;
      }
      portFlag = v;
      i += 2;
      continue;
    }
    if (a === "--from" || a === "--to") {
      i += 2;
      continue;
    }
    process.stderr.write(`paradius analytics: unknown argument ${a}\n`);
    printUsage();
    return 1;
  }
  const parsed = parsePort(portFlag, env);
  if (typeof parsed === "object") {
    process.stderr.write(`paradius analytics: ${parsed.error}\n`);
    return 1;
  }
  if (parsed > 65535) {
    process.stderr.write("paradius analytics: invalid --port\n");
    return 1;
  }

  let server;
  try {
    server = await createDashboardServer({ cwd: process.cwd(), port: parsed });
  } catch (err) {
    process.stderr.write(
      `paradius analytics: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return 1;
  }

  process.stdout.write(`Dashboard running at ${server.url}\nCtrl+C to stop\n`);

  if (!noOpen) {
    openBrowser(server.url);
  }

  const shutdown = async (): Promise<void> => {
    try {
      await server.close();
    } catch {
      /* ignore */
    }
  };

  if (hooks?.stopWhen) {
    await hooks.stopWhen;
    await shutdown();
    return 0;
  }

  await new Promise<void>((resolve) => {
    const done = (): void => {
      process.off("SIGINT", done);
      process.off("SIGTERM", done);
      void shutdown().then(() => resolve());
    };
    process.once("SIGINT", done);
    process.once("SIGTERM", done);
  });
  return 0;
}
