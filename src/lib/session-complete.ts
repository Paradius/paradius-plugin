import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "./atomic-write.js";
import { SESSION_DONE_FILENAME } from "./session-reconstruction.js";

export interface SessionCompleteOptions {
  outcome?: "gates-passed" | "user-closed" | "other";
  note?: string;
}

/**
 * Write `.session.done` inside sessionDir. Idempotent: overwrites if exists.
 * Marker body is a short JSON with completed_at ISO timestamp + outcome.
 */
export async function writeSessionDone(
  sessionDir: string,
  options: SessionCompleteOptions = {},
): Promise<string> {
  await mkdir(sessionDir, { recursive: true });
  const markerPath = join(sessionDir, SESSION_DONE_FILENAME);
  const body = JSON.stringify(
    {
      completed_at: new Date().toISOString(),
      outcome: options.outcome ?? "other",
      ...(options.note ? { note: options.note } : {}),
    },
    null,
    2,
  );
  await atomicWrite(markerPath, `${body}\n`);
  return markerPath;
}
