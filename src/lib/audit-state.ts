import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";

const SeveritySchema = z.enum(["critical", "high", "medium", "low"]);

const StopReasonSchema = z.union([
  z.null(),
  z.enum(["stop_condition_met", "test_failure", "human_stop", "max_iterations"]),
]);

export const AuditFindingSchema = z.object({
  id: z.string().min(1),
  severity: SeveritySchema,
  file: z.string(),
  line_hint: z.number().int().nullable(),
  description: z.string(),
  evidence: z.string(),
  found_at_iteration: z.number().int().nonnegative(),
  resolved: z.boolean(),
});

export type AuditFinding = z.infer<typeof AuditFindingSchema>;

export const AuditStateV1Schema = z.object({
  schema_version: z.literal(1),
  session_id: z.string().min(1),
  created_at: z.number(),
  last_updated_at: z.number(),
  current_iteration: z.number().int().nonnegative(),
  max_iterations: z.number().int().positive(),
  stopped_at: z.number().nullable(),
  stop_reason: StopReasonSchema,
  findings: z.array(AuditFindingSchema),
});

export type AuditStateV1 = z.infer<typeof AuditStateV1Schema>;

export type AuditStopReason = z.infer<typeof StopReasonSchema>;

export function auditStatePath(sessionId: string, baseDir = ".cursor-session"): string {
  return join(baseDir, sessionId, "audit-state.json");
}

export async function readAuditState(path: string): Promise<AuditStateV1 | null> {
  try {
    const raw = await readFile(path, "utf8");
    let json: unknown;
    try {
      json = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
    const parsed = AuditStateV1Schema.safeParse(json);
    if (!parsed.success) return null;
    return parsed.data;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return null;
  }
}

export async function writeAuditState(path: string, state: AuditStateV1): Promise<void> {
  const data = AuditStateV1Schema.parse(state);
  await mkdir(dirname(path), { recursive: true });
  await atomicWrite(path, `${JSON.stringify(data)}\n`);
}

export function mergeFindings(state: AuditStateV1, newFindings: AuditFinding[]): AuditStateV1 {
  const byId = new Map<string, AuditFinding>();
  for (const f of state.findings) {
    byId.set(f.id, f);
  }
  for (const f of newFindings) {
    byId.set(f.id, f);
  }
  return {
    ...state,
    findings: [...byId.values()],
    last_updated_at: Date.now(),
  };
}
