import { spawn } from "node:child_process";
import { isAbsolute, resolve as resolvePath } from "node:path";

import { type DashboardServer, createDashboardServer } from "../dashboard/server.js";
import { resolveWorkspaceCwd } from "../lib/workspace-resolve.js";

export interface AnalyticsMainHooks {
  /** When resolved, closes the server and ends `analyticsMain` (for tests). */
  stopWhen?: Promise<void>;
}

function printUsage(): void {
  process.stdout.write(
    "usage: paradius analytics [--port <n>] [--no-open] [--workspace <path>] [--from <iso>] [--to <iso>]\n",
  );
}

function parsePort(raw: string | undefined, env: NodeJS.ProcessEnv): number | { error: string } {
  if (raw == null || raw === "") {
    const e = env.PARADIUS_DASHBOARD_PORT;
    if (e == null || e === "") return 0;
    const n = Number.parseInt(e, 10);
    if (!Number.isFinite(n) || n < 0 || n > 65535)
      return { error: "invalid PARADIUS_DASHBOARD_PORT" };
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
  let fromArg: string | undefined;
  let toArg: string | undefined;
  let workspaceArg: string | undefined;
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
    if (a === "--workspace") {
      const v = argv[i + 1];
      if (v == null || v.startsWith("--")) {
        process.stderr.write("paradius analytics: --workspace requires a value\n");
        return 1;
      }
      workspaceArg = v;
      i += 2;
      continue;
    }
    if (a === "--from") {
      const v = argv[i + 1];
      if (v == null || v.startsWith("--")) {
        process.stderr.write("paradius analytics: --from requires a value\n");
        return 1;
      }
      fromArg = v;
      i += 2;
      continue;
    }
    if (a === "--to") {
      const v = argv[i + 1];
      if (v == null || v.startsWith("--")) {
        process.stderr.write("paradius analytics: --to requires a value\n");
        return 1;
      }
      toArg = v;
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

  // Resolve workspace before starting the server so the dashboard reads the right
  // .cursor-session/logs/. Order: explicit --workspace > resolveWorkspaceCwd
  // (PARADIUS_CWD/Cursor envs/walk-up to .cursor marker) > process.cwd().
  let workspaceCwd: string;
  let resolvedSource: string;
  if (workspaceArg && workspaceArg.length > 0) {
    workspaceCwd = isAbsolute(workspaceArg)
      ? workspaceArg
      : resolvePath(process.cwd(), workspaceArg);
    resolvedSource = "--workspace";
  } else {
    const r = await resolveWorkspaceCwd({ env, processCwd: process.cwd() });
    workspaceCwd = r.cwd;
    resolvedSource = r.source;
  }

  let server: DashboardServer;
  try {
    server = await createDashboardServer({ cwd: workspaceCwd, port: parsed });
  } catch (err) {
    process.stderr.write(
      `paradius analytics: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return 1;
  }

  const qs: string[] = [];
  if (fromArg) qs.push(`from=${encodeURIComponent(fromArg)}`);
  if (toArg) qs.push(`to=${encodeURIComponent(toArg)}`);
  const inner =
    qs.length > 0
      ? `?token=${encodeURIComponent(server.token)}&${qs.join("&")}`
      : `?token=${encodeURIComponent(server.token)}`;
  const fragment = `#/${inner}`;

  process.stdout.write(`Dashboard running at ${server.url}${fragment}\n`);
  process.stdout.write(`Workspace: ${workspaceCwd} (source: ${resolvedSource})\n`);
  process.stdout.write(`Token: ${server.token}\n`);
  process.stdout.write("Authorization: Bearer <token> required for /api/*\n");
  process.stdout.write("Ctrl+C to stop\n");

  if (env.PARADIUS_STOPWHEN_TEST === "1") {
    await server.close();
    return 0;
  }

  if (!noOpen) {
    openBrowser(`${server.url}${fragment}`);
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
