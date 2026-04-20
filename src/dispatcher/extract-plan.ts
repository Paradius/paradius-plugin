import { z } from "zod";

const PlanBodySchema = z.object({
  path: z.string().min(1),
  subtasks: z.array(z.object({ id: z.string().min(1), title: z.string().min(1) })).min(1),
});

export type ParsedDispatchPlan = z.infer<typeof PlanBodySchema>;

/**
 * Best-effort parse of `plan` from assistant text (full JSON or fenced block, with or without wrapper `{ "plan": ... }`).
 */
export function tryParsePlanFromAssistantText(text: string): ParsedDispatchPlan | undefined {
  const trimmed = text.trim();
  const chunks: string[] = [trimmed];
  const fence = /```(?:json)?\s*([\s\S]*?)```/m.exec(trimmed);
  if (fence?.[1]) chunks.push(fence[1].trim());

  for (const chunk of chunks) {
    if (!chunk) continue;
    try {
      const j: unknown = JSON.parse(chunk);
      if (j && typeof j === "object") {
        const rec = j as Record<string, unknown>;
        if ("plan" in rec && rec.plan && typeof rec.plan === "object") {
          const p = PlanBodySchema.safeParse(rec.plan);
          if (p.success) return p.data;
        }
        if ("path" in rec && "subtasks" in rec) {
          const p = PlanBodySchema.safeParse(rec);
          if (p.success) return p.data;
        }
      }
    } catch {
      /* try next */
    }
  }
  return undefined;
}

/**
 * Best-effort parse of `decisions` from the last JSON fenced code block in assistant text.
 */
export function tryParseDecisionsFromAssistantText(text: string): string[] | undefined {
  const re = /```json\s*([\s\S]*?)\s*```/g;
  let lastBody: string | undefined;
  for (;;) {
    const m = re.exec(text);
    if (m === null) break;
    lastBody = m[1]?.trim();
  }
  if (lastBody === undefined || lastBody.length === 0) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(lastBody);
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object") return undefined;
  const rec = parsed as Record<string, unknown>;
  const raw = rec.decisions;
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const t = item.trim();
    if (t.length === 0) continue;
    out.push(t);
  }
  return out.length > 0 ? out : undefined;
}
