import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";

export const SESSION_DONE_FILENAME = ".session.done";

export const DispatchStatsSchema = z.object({
  ok: z.number().int().nonnegative(),
  fail: z.number().int().nonnegative(),
  trunc: z.number().int().nonnegative(),
  running: z.number().int().nonnegative(),
  total_cost_tokens: z.number().nonnegative().optional(),
});
export type DispatchStats = z.infer<typeof DispatchStatsSchema>;

export const GateEvidenceSchema = z
  .object({
    reviewer_breadcrumbs: z.array(z.string()),
    verifier_breadcrumbs: z.array(z.string()),
  })
  .nullable();
export type GateEvidence = z.infer<typeof GateEvidenceSchema>;

export const SessionMarkerSchema = z.object({
  version: z.literal(1),
  outcome: z.enum(["gates-passed", "user-closed", "force-closed", "other"]),
  completed_at: z.string(),
  completed_by: z.string().optional(),
  note: z.string().optional(),
  dispatch_stats: DispatchStatsSchema,
  gate_evidence: GateEvidenceSchema,
});
export type SessionMarker = z.infer<typeof SessionMarkerSchema>;

export interface WriteMarkerInput {
  outcome: SessionMarker["outcome"];
  note?: string;
  completed_by?: string;
  dispatch_stats: DispatchStats;
  gate_evidence: GateEvidence;
}

export async function writeSessionMarker(
  sessionDir: string,
  input: WriteMarkerInput,
): Promise<string> {
  await mkdir(sessionDir, { recursive: true });
  const payload: SessionMarker = {
    version: 1,
    outcome: input.outcome,
    completed_at: new Date().toISOString(),
    ...(input.completed_by !== undefined ? { completed_by: input.completed_by } : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
    dispatch_stats: input.dispatch_stats,
    gate_evidence: input.gate_evidence,
  };
  const path = join(sessionDir, SESSION_DONE_FILENAME);
  await atomicWrite(path, `${JSON.stringify(payload, null, 2)}\n`);
  return path;
}

export type ReadMarkerResult =
  | { kind: "absent" }
  | { kind: "corrupt"; error: string }
  | { kind: "structured"; data: SessionMarker };

/** True when the marker means the session should not be listed as incomplete. */
export function sessionMarkerIndicatesClosed(marker: ReadMarkerResult): boolean {
  return marker.kind === "structured";
}

export async function readSessionMarker(sessionDir: string): Promise<ReadMarkerResult> {
  const path = join(sessionDir, SESSION_DONE_FILENAME);
  try {
    await access(path);
  } catch {
    return { kind: "absent" };
  }
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    return { kind: "corrupt", error: err instanceof Error ? err.message : String(err) };
  }
  if (raw.trim().length === 0) {
    return { kind: "corrupt", error: "empty marker file" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      kind: "corrupt",
      error: `JSON parse: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  const v1 = SessionMarkerSchema.safeParse(parsed);
  if (v1.success) return { kind: "structured", data: v1.data };
  return { kind: "corrupt", error: v1.success ? "invalid marker" : v1.error.message };
}
