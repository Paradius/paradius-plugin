import { join } from "node:path";
import { atomicWrite } from "../lib/atomic-write.js";

export function dispatchHeartbeatDir(sDir: string, dispatchId: string): string {
  return join(sDir, "dispatches", dispatchId);
}

export interface DispatchHeartbeatPayload {
  dispatch_id: string;
  role: string;
  elapsed_ms: number;
  tool_calls_so_far: number;
  last_tool: string | null;
  last_snippet: string;
  updated_at: string;
}

export async function writeDispatchHeartbeat(
  hbDir: string,
  payload: DispatchHeartbeatPayload,
): Promise<void> {
  const path = join(hbDir, "heartbeat.json");
  const snippet =
    payload.last_snippet.length > 200 ? payload.last_snippet.slice(-200) : payload.last_snippet;
  const body: DispatchHeartbeatPayload = { ...payload, last_snippet: snippet };
  await atomicWrite(path, `${JSON.stringify(body)}\n`);
}
