import { randomBytes, timingSafeEqual } from "node:crypto";

export function generateBearer(): string {
  return randomBytes(32).toString("base64url");
}

export function isBearerValid(header: string | undefined, expected: string): boolean {
  if (!header || !header.startsWith("Bearer ")) return false;
  const got = header.slice("Bearer ".length);
  if (got.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  } catch {
    return false;
  }
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function isHostAllowed(host: string | undefined, port: number): boolean {
  if (typeof host !== "string" || host.length === 0) return false;
  const lastColon = host.lastIndexOf(":");
  let hostPart = host;
  let portPart: number | null = null;
  if (host.startsWith("[")) {
    const close = host.indexOf("]");
    if (close < 0) return false;
    hostPart = host.slice(0, close + 1);
    if (close + 1 < host.length && host[close + 1] === ":") {
      portPart = Number.parseInt(host.slice(close + 2), 10);
    }
  } else if (lastColon > 0 && !host.includes("[")) {
    hostPart = host.slice(0, lastColon);
    portPart = Number.parseInt(host.slice(lastColon + 1), 10);
  }
  if (!LOOPBACK_HOSTS.has(hostPart)) return false;
  if (portPart !== null && portPart !== port) return false;
  return true;
}
