import { z } from "zod";

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

const dateOrIso = z.union([z.string().regex(DATE_ONLY_RE), z.string().regex(ISO_RE)]);

export const QueryWindowSchema = z.object({
  from: dateOrIso.optional(),
  to: dateOrIso.optional(),
});

export interface DateWindow {
  fromMs: number;
  toMs: number;
}

function parseOne(s: string, mode: "start" | "end"): number {
  if (DATE_ONLY_RE.test(s)) {
    const suffix = mode === "start" ? "T00:00:00.000Z" : "T23:59:59.999Z";
    const t = Date.parse(`${s}${suffix}`);
    if (!Number.isFinite(t)) throw new Error(`invalid ISO date: ${s}`);
    return t;
  }
  if (ISO_RE.test(s)) {
    const t = Date.parse(s);
    if (!Number.isFinite(t)) throw new Error(`invalid ISO timestamp: ${s}`);
    return t;
  }
  throw new Error(`invalid ISO: ${s}`);
}

export function parseQueryWindow(q: { from?: string; to?: string }): DateWindow {
  const fromMs = q.from == null || q.from === "" ? 0 : parseOne(q.from, "start");
  const toMs = q.to == null || q.to === "" ? Date.now() : parseOne(q.to, "end");
  if (fromMs > toMs) {
    throw new Error(`'from' must be <= 'to' (got from=${q.from} to=${q.to})`);
  }
  return { fromMs, toMs };
}
