import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { atomicWrite } from "./atomic-write.js";

export async function isConfirmedWithinTtl(stateFile: string, ttlMs: number): Promise<boolean> {
  try {
    const raw = await readFile(stateFile, "utf8");
    const parsed = JSON.parse(raw) as { last_confirmed_at?: number };
    if (typeof parsed.last_confirmed_at !== "number") return false;
    return Date.now() - parsed.last_confirmed_at <= ttlMs;
  } catch {
    return false;
  }
}

export async function recordConfirmation(stateFile: string): Promise<void> {
  await mkdir(dirname(stateFile), { recursive: true });
  await atomicWrite(stateFile, `${JSON.stringify({ last_confirmed_at: Date.now() })}\n`);
}
