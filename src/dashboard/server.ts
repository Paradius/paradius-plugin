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
  truncations,
} from "../lib/metrics-queries.js";
import type { SessionDetail } from "../lib/metrics-queries.js";

export const API_ENDPOINTS = [
  "/api/health",
  "/api/overview",
  "/api/sessions",
  "/api/sessions/:id",
  "/api/roles/stats",
  "/api/hooks/stats",
  "/api/truncations",
] as const;

const SESSION_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

export interface DashboardServer {
  url: string;
  port: number;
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
  const path = join(here, "index.html");
  return readFileSync(path, "utf8");
}

export interface ParsedQueryOpts {
  from?: string;
  to?: string;
  status?: "done" | "running" | "disrupted";
  profile?: string;
  limit?: number;
  offset?: number;
  sampleLimit?: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}/;

function parseUintParam(name: string, raw: string, allowZero: boolean): number | { error: string } {
  if (!/^\d+$/.test(raw)) return { error: `invalid ${name}` };
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0) return { error: `invalid ${name}` };
  if (!allowZero && n === 0) return { error: `invalid ${name}` };
  return n;
}

export function parseQueryOpts(search: string): ParsedQueryOpts | { error: string } {
  const q = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const out: ParsedQueryOpts = {};
  const from = q.get("from");
  if (from != null && from !== "") {
    if (!ISO_DATE_RE.test(from)) return { error: "invalid from" };
    out.from = from;
  }
  const to = q.get("to");
  if (to != null && to !== "") {
    if (!ISO_DATE_RE.test(to)) return { error: "invalid to" };
    out.to = to;
  }
  const status = q.get("status");
  if (status != null && status !== "") {
    if (status !== "done" && status !== "running" && status !== "disrupted") {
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

function jsonSessionDetail(res: ServerResponse, detail: SessionDetail): void {
  const summary = {
    ...detail.summary,
    roleCounts: Object.fromEntries(detail.summary.roleCounts),
  };
  json(res, 200, { ...detail, summary });
}

function json(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const headers: Record<string, string> = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

export function redactCwdInMessage(cwd: string, message: string): string {
  return message.split(cwd).join("<cwd>");
}

function sanitizeErr(cwd: string, err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  return redactCwdInMessage(cwd, m);
}

export async function createDashboardServer(opts: {
  cwd: string;
  port?: number;
}): Promise<DashboardServer> {
  const cwd = opts.cwd;
  const version = readPackageVersion(cwd);
  let html: string;
  try {
    html = loadDashboardHtml();
  } catch {
    html = "<!doctype html><html><body>Paradius Analytics (missing index.html)</body></html>";
  }

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void (async () => {
      if (req.method !== "GET") {
        res.writeHead(405, {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        });
        res.end(JSON.stringify({ error: { code: "METHOD_NOT_ALLOWED", message: "GET only" } }));
        return;
      }
      const u = parseUrl(req.url ?? "/", false, true);
      const pathname = u.pathname ?? "/";
      try {
        if (pathname === "/") {
          res.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
          });
          res.end(html);
          return;
        }
        if (pathname === "/api/health") {
          json(res, 200, { ok: true, version });
          return;
        }
        if (pathname === "/api/overview") {
          const data = await overviewKpis(cwd);
          json(res, 200, data);
          return;
        }
        if (pathname === "/api/sessions") {
          const parsed = parseQueryOpts(u.search ?? "");
          if ("error" in parsed) {
            json(res, 400, { error: { code: "BAD_QUERY", message: parsed.error } });
            return;
          }
          const data = await listSessions(cwd, parsed);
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
          const detail = await sessionDetail(cwd, id);
          if (!detail) {
            json(res, 404, { error: { code: "NOT_FOUND", message: "session not found" } });
            return;
          }
          jsonSessionDetail(res, detail);
          return;
        }
        if (pathname === "/api/roles/stats") {
          const parsed = parseQueryOpts(u.search ?? "");
          if ("error" in parsed) {
            json(res, 400, { error: { code: "BAD_QUERY", message: parsed.error } });
            return;
          }
          const { from, to } = parsed;
          const data = await rolesStats(cwd, { from, to });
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
          const data = await hookStats(cwd, { from, to, sampleLimit });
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
          const data = await truncations(cwd, { from, to, limit });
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
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
