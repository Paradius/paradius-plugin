import { randomUUID } from "node:crypto";
import { join } from "node:path";

export function resolveSessionId(env: NodeJS.ProcessEnv = process.env): string {
  return env.PARADIUS_SESSION_ID?.trim() || randomUUID();
}

export function sessionDir(sessionId: string, workspaceRoot: string): string {
  return join(workspaceRoot, ".cursor-session", sessionId);
}
