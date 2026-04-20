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

export const DECISION_MAX_LEN = 1024;
export const DECISIONS_MAX_ITEMS = 50;

interface Fence {
  kind: "paradius-decisions" | "json";
  body: string;
}

const FENCE_RE = /```([a-z0-9-]*)\s*\n([\s\S]*?)```/gi;

function collectFences(text: string): Fence[] {
  const out: Fence[] = [];
  FENCE_RE.lastIndex = 0;
  for (;;) {
    const m = FENCE_RE.exec(text);
    if (m === null) break;
    const label = (m[1] ?? "").toLowerCase();
    const body = m[2] ?? "";
    if (label === "paradius-decisions") out.push({ kind: "paradius-decisions", body });
    else if (label === "json" || label === "") out.push({ kind: "json", body });
  }
  return out;
}

function pickPreferredFence(fences: Fence[]): Fence | undefined {
  const paradius = fences.filter((f) => f.kind === "paradius-decisions");
  if (paradius.length > 0) return paradius[paradius.length - 1];
  const json = fences.filter((f) => f.kind === "json");
  if (json.length > 0) return json[json.length - 1];
  return undefined;
}

function sanitizeDecisions(raw: unknown): string[] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const decisions = (raw as Record<string, unknown>).decisions;
  if (!Array.isArray(decisions)) return undefined;
  const out: string[] = [];
  for (const item of decisions) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed.length === 0) continue;
    out.push(trimmed.slice(0, DECISION_MAX_LEN));
    if (out.length >= DECISIONS_MAX_ITEMS) break;
  }
  return out.length > 0 ? out : undefined;
}

export interface ParsedDecisionsMeta {
  decisions: string[] | undefined;
  /** Fence kind whose body was chosen for parsing (none if no candidate fence). */
  pickedFence: "paradius-decisions" | "json" | "none";
  /** True when a decisions-looking fence block existed but JSON or `decisions` shape failed. */
  parseFailed: boolean;
}

/**
 * Parse `decisions` from assistant text: prefers trailing ` ```paradius-decisions ` over ` ```json ` / unlabeled fences.
 */
export function parseDecisionsFromAssistantText(text: string): ParsedDecisionsMeta {
  const fences = collectFences(text);
  const picked = pickPreferredFence(fences);
  if (!picked) {
    return { decisions: undefined, pickedFence: "none", parseFailed: false };
  }
  const trimmed = picked.body.trim();
  if (!trimmed) {
    return { decisions: undefined, pickedFence: picked.kind, parseFailed: true };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { decisions: undefined, pickedFence: picked.kind, parseFailed: true };
  }
  const decisions = sanitizeDecisions(parsed);
  if (decisions === undefined) {
    return { decisions: undefined, pickedFence: picked.kind, parseFailed: true };
  }
  return { decisions, pickedFence: picked.kind, parseFailed: false };
}

/**
 * Best-effort parse of `decisions` from fenced JSON in assistant text (OVERVIEW §8 — `paradius-decisions` preferred).
 */
export function tryParseDecisionsFromAssistantText(text: string): string[] | undefined {
  return parseDecisionsFromAssistantText(text).decisions;
}
