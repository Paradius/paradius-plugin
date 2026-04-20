import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { SESSION_DONE_FILENAME, writeSessionMarker } from "./session-marker.js";

export interface SessionCompleteOptions {
  outcome?: "gates-passed" | "user-closed" | "other";
  note?: string;
}

/**
 * Write `.session.done` inside sessionDir (structured v1). Idempotent: overwrites if exists.
 * Prefer {@link writeSessionMarker} for full control.
 */
export async function writeSessionDone(
  sessionDir: string,
  options: SessionCompleteOptions = {},
): Promise<string> {
  await mkdir(sessionDir, { recursive: true });
  const o = options.outcome ?? "other";
  const mapped = o === "gates-passed" || o === "user-closed" || o === "other" ? o : "other";
  return writeSessionMarker(sessionDir, {
    outcome: mapped,
    ...(options.note !== undefined ? { note: options.note } : {}),
    dispatch_stats: { ok: 0, fail: 0, trunc: 0, running: 0, total_cost_tokens: 0 },
    gate_evidence: null,
  });
}

export { SESSION_DONE_FILENAME };
