import { readFileSync } from "node:fs";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseUrl } from "node:url";

import {
  hookStats,
  listSessions,
  overviewKpis,
  rolesStats,
  sessionDetail,
  ticketCosts,
  truncations,
} from "../lib/metrics-queries.js";
import { generateBearer, isBearerValid, isHostAllowed } from "./auth.js";
import { getProductionReadinessData } from "./production-readiness.js";
import { QueryWindowSchema, parseQueryWindow } from "./query-window.js";
export const API_ENDPOINTS = [
  "/api/health",
  "/api/overview",
  "/api/sessions",
  "/api/sessions/:id",
  "/api/roles/stats",
  "/api/hooks/stats",
  "/api/truncations",
  "/api/ticket-costs",
  "/api/production-readiness",
] as const;

const SESSION_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

export interface DashboardServer {
  url: string;
  port: number;
  token: string;
  close(): Promise<void>;
}

function readPackageVersion(cwd: string): string {
  try {
    const raw = readFileSync(join(cwd, "package.json"), "utf8");
    const p = JSON.parse(raw) as { version?: string };
    return String(p.version ?? "0.0.0");
  } catch {
    return "0.0.0";
  }
}

function loadDashboardHtml(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // esbuild bundles this file into multiple entrypoints:
  //   - dist/dashboard/server.mjs   (standalone — `here` = dist/dashboard)
  //   - dist/paradius.mjs           (CLI entry  — `here` = dist)
  //   - dist/cli/analytics-cmd.mjs  (sub-CLI    — `here` = dist/cli)
  // Index HTML lives at dist/dashboard/index.html. Probe both sibling
  // and `./dashboard/index.html` so every entrypoint resolves the asset
  // without requiring duplicated copies on disk.
  const candidates = [
    join(here, "index.html"),
    join(here, "dashboard", "index.html"),
    join(here, "..", "dashboard", "index.html"),
  ];
  for (const path of candidates) {
    try {
      return readFileSync(path, "utf8");
    } catch {
      /* try next candidate */
    }
  }
  throw new Error(`dashboard index.html not found. Searched: ${candidates.join(", ")}`);
}

export interface ParsedQueryOpts {
  from?: string;
  to?: string;
  status?: "done" | "running" | "idle" | "disrupted";
  profile?: string;
  limit?: number;
  offset?: number;
  sampleLimit?: number;
}

function parseUintParam(name: string, raw: string, allowZero: boolean): number | { error: string } {
  if (!/^\d+$/.test(raw)) return { error: `invalid ${name}` };
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0) return { error: `invalid ${name}` };
  if (!allowZero && n === 0) return { error: `invalid ${name}` };
  return n;
}

const ISO_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;

export function parseQueryOpts(search: string): ParsedQueryOpts | { error: string } {
  const q = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const out: ParsedQueryOpts = {};
  const from = q.get("from");
  if (from != null && from !== "") {
    if (!ISO_DATE_PREFIX_RE.test(from)) return { error: "invalid from" };
    out.from = from;
  }
  const to = q.get("to");
  if (to != null && to !== "") {
    if (!ISO_DATE_PREFIX_RE.test(to)) return { error: "invalid to" };
    out.to = to;
  }
  const status = q.get("status");
  if (status != null && status !== "") {
    if (status !== "done" && status !== "running" && status !== "idle" && status !== "disrupted") {
      return { error: "invalid status" };
    }
    out.status = status;
  }
  const profile = q.get("profile");
  if (profile != null && profile !== "") out.profile = profile;
  const limitRaw = q.get("limit");
  if (limitRaw != null && limitRaw !== "") {
    const n = parseUintParam("limit", limitRaw, false);
    if (typeof n === "object") return n;
    out.limit = n;
  }
  const offsetRaw = q.get("offset");
  if (offsetRaw != null && offsetRaw !== "") {
    const n = parseUintParam("offset", offsetRaw, true);
    if (typeof n === "object") return n;
    out.offset = n;
  }
  const sampleRaw = q.get("sampleLimit");
  if (sampleRaw != null && sampleRaw !== "") {
    const n = parseUintParam("sampleLimit", sampleRaw, false);
    if (typeof n === "object") return n;
    out.sampleLimit = n;
  }
  return out;
}

function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const payload =
    status >= 200 && status < 300 && body && typeof body === "object" && !Array.isArray(body)
      ? { ...(body as Record<string, unknown>), last_updated_at: new Date().toISOString() }
      : body;
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(JSON.stringify(payload));
}

export function redactCwdInMessage(cwd: string, message: string): string {
  return message.split(cwd).join("<cwd>");
}

function sanitizeErr(cwd: string, err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  return redactCwdInMessage(cwd, m);
}

function parseDateWindowFromSearch(
  search: string,
): ReturnType<typeof parseQueryWindow> | { error: string } {
  const q = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const fr = q.get("from");
  const tr = q.get("to");
  const raw = {
    from: fr && fr !== "" ? fr : undefined,
    to: tr && tr !== "" ? tr : undefined,
  };
  const z = QueryWindowSchema.safeParse(raw);
  if (!z.success) {
    return { error: z.error.message };
  }
  try {
    return parseQueryWindow({
      from: z.data.from,
      to: z.data.to,
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function createDashboardServer(opts: {
  cwd: string;
  port?: number;
}): Promise<DashboardServer> {
  const cwd = opts.cwd;
  const version = readPackageVersion(cwd);
  const token = generateBearer();
  let html: string;
  try {
    html = loadDashboardHtml();
  } catch {
    html = "<!doctype html><html><body>Paradius Analytics (missing index.html)</body></html>";
  }

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      const hostHeader = req.headers.host;
      const port = (server.address() as { port: number } | null)?.port ?? 0;
      if (!isHostAllowed(hostHeader, port)) {
        res.writeHead(421, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: { code: "MISDIRECTED", message: "bad Host header" } }));
        return;
      }

      if (req.method !== "GET") {
        res.writeHead(405, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: { code: "METHOD_NOT_ALLOWED", message: "GET only" } }));
        return;
      }

      const u = parseUrl(req.url ?? "/", false, true);
      const pathname = u.pathname ?? "/";

      if (pathname === "/") {
        const injected = html.replace(
          "</head>",
          `<script>window.PARADIUS_BEARER=${JSON.stringify(token)};</script></head>`,
        );
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        });
        res.end(injected);
        return;
      }

      const auth = req.headers.authorization;
      if (pathname.startsWith("/api/") && !isBearerValid(auth, token)) {
        res.writeHead(401, { "content-type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({ error: { code: "UNAUTHORIZED", message: "missing or invalid bearer" } }),
        );
        return;
      }

      try {
        if (pathname === "/api/health") {
          json(res, 200, { ok: true, version });
          return;
        }

        const dw = parseDateWindowFromSearch(u.search ?? "");
        if ("error" in dw) {
          json(res, 400, { error: { code: "BAD_QUERY", message: dw.error } });
          return;
        }

        if (pathname === "/api/overview") {
          const data = await overviewKpis(cwd, { dateWindow: dw, ndjsonLogMode: "prod" });
          json(res, 200, {
            workspace: cwd,
            ...data,
          });
          return;
        }

        if (pathname === "/api/sessions") {
          const parsed = parseQueryOpts(u.search ?? "");
          if ("error" in parsed) {
            json(res, 400, { error: { code: "BAD_QUERY", message: parsed.error } });
            return;
          }
          const data = await listSessions(cwd, {
            ...parsed,
            dateWindow: dw,
            ndjsonLogMode: "prod",
          });
          json(res, 200, data);
          return;
        }

        const mSess = /^\/api\/sessions\/([^/]+)$/.exec(pathname);
        if (mSess) {
          let id = mSess[1];
          try {
            id = decodeURIComponent(id);
          } catch {
            json(res, 400, { error: { code: "INVALID_SESSION_ID", message: "bad encoding" } });
            return;
          }
          if (id.includes("..") || !SESSION_ID_RE.test(id)) {
            json(res, 400, { error: { code: "INVALID_SESSION_ID", message: "invalid id" } });
            return;
          }
          const detail = await sessionDetail(cwd, id, { ndjsonLogMode: "prod" });
          if (!detail) {
            json(res, 404, { error: { code: "NOT_FOUND", message: "session not found" } });
            return;
          }
          const { budget, ...sessionRest } = detail;
          json(res, 200, {
            session: sessionRest,
            budget: budget === undefined ? null : budget,
          });
          return;
        }

        if (pathname === "/api/roles/stats") {
          const parsed = parseQueryOpts(u.search ?? "");
          if ("error" in parsed) {
            json(res, 400, { error: { code: "BAD_QUERY", message: parsed.error } });
            return;
          }
          const { from, to, ...rest } = parsed;
          const data = await rolesStats(cwd, {
            ...rest,
            from,
            to,
            dateWindow: dw,
            ndjsonLogMode: "prod",
          });
          json(res, 200, data);
          return;
        }

        if (pathname === "/api/hooks/stats") {
          const parsed = parseQueryOpts(u.search ?? "");
          if ("error" in parsed) {
            json(res, 400, { error: { code: "BAD_QUERY", message: parsed.error } });
            return;
          }
          const { from, to, sampleLimit } = parsed;
          const data = await hookStats(cwd, {
            from,
            to,
            sampleLimit,
            dateWindow: dw,
            ndjsonLogMode: "prod",
          });
          json(res, 200, data);
          return;
        }

        if (pathname === "/api/truncations") {
          const parsed = parseQueryOpts(u.search ?? "");
          if ("error" in parsed) {
            json(res, 400, { error: { code: "BAD_QUERY", message: parsed.error } });
            return;
          }
          const { from, to, limit } = parsed;
          const data = await truncations(cwd, {
            from,
            to,
            limit,
            dateWindow: dw,
            ndjsonLogMode: "prod",
          });
          json(res, 200, data);
          return;
        }

        if (pathname === "/api/ticket-costs") {
          const data = await ticketCosts(cwd, { dateWindow: dw });
          json(res, 200, data);
          return;
        }

        if (pathname === "/api/production-readiness") {
          const q = new URLSearchParams(u.search ?? "");
          let ticketLimit = 20;
          const limitRaw = q.get("limit");
          if (limitRaw != null && limitRaw !== "") {
            const n = parseUintParam("limit", limitRaw, false);
            if (typeof n === "object") {
              json(res, 400, { error: { code: "BAD_QUERY", message: n.error } });
              return;
            }
            ticketLimit = Math.min(n, 100);
          }
          const data = await getProductionReadinessData(cwd, { dateWindow: dw, ticketLimit });
          json(res, 200, data);
          return;
        }

        json(res, 404, { error: { code: "NOT_FOUND", message: "unknown route" } });
      } catch (err) {
        json(res, 500, {
          error: {
            code: "INTERNAL",
            message: sanitizeErr(cwd, err),
          },
        });
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port ?? 0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("dashboard server: no address");
  }
  const port = addr.port;
  const url = `http://127.0.0.1:${port}`;

  return {
    url,
    port,
    token,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
