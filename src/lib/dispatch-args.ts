/**
 * Cursor has sent three shapes for MCP tool input across versions:
 *   wrapped-obj:    { tool_input: { role, task, ... }, ... }
 *   wrapped-string: { tool_input: "{\"role\":...,\"task\":...}", ... }  // current (≥ 2026-04)
 *   flat:           { role, task, ... }                                 // legacy / probes
 * None is documented, so we normalize all three and report which shape we saw
 * for observability. `shape: "unknown"` means no form matched.
 *
 * Precedence: `wrapped` beats `flat` (canonical), and object form beats string
 * form inside `tool_input` when both would apply.
 */
export interface DispatchArgs {
  role: string | undefined;
  task: string | undefined;
  routingAck: string | undefined;
  subprojectCwd: string | undefined;
  shape: "wrapped" | "wrapped-string" | "flat" | "unknown";
}

function pickRoutingAck(o: Record<string, unknown>): string | undefined {
  if (typeof o.routing_ack === "string") return o.routing_ack;
  if (typeof o.routingAck === "string") return o.routingAck;
  return undefined;
}

function pickSubprojectCwd(o: Record<string, unknown>): string | undefined {
  if (typeof o.subproject_cwd === "string") return o.subproject_cwd;
  if (typeof o.subprojectCwd === "string") return o.subprojectCwd;
  return undefined;
}

function readWrappedObject(w: Record<string, unknown>): DispatchArgs | null {
  if (typeof w.role !== "string" && typeof w.task !== "string") return null;
  return {
    role: typeof w.role === "string" ? w.role : undefined,
    task: typeof w.task === "string" ? w.task : undefined,
    routingAck: pickRoutingAck(w),
    subprojectCwd: pickSubprojectCwd(w),
    shape: "wrapped",
  };
}

function readWrappedString(s: string): DispatchArgs | null {
  const trimmed = s.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const p = parsed as Record<string, unknown>;
    if (typeof p.role !== "string" && typeof p.task !== "string") return null;
    return {
      role: typeof p.role === "string" ? p.role : undefined,
      task: typeof p.task === "string" ? p.task : undefined,
      routingAck: pickRoutingAck(p),
      subprojectCwd: pickSubprojectCwd(p),
      shape: "wrapped-string",
    };
  } catch {
    return null;
  }
}

export function extractDispatchArgs(raw: unknown): DispatchArgs {
  if (!raw || typeof raw !== "object") {
    return {
      role: undefined,
      task: undefined,
      routingAck: undefined,
      subprojectCwd: undefined,
      shape: "unknown",
    };
  }
  const obj = raw as Record<string, unknown>;
  const wrapped = obj.tool_input;
  if (wrapped && typeof wrapped === "object") {
    const hit = readWrappedObject(wrapped as Record<string, unknown>);
    if (hit) return hit;
  }
  if (typeof wrapped === "string") {
    const hit = readWrappedString(wrapped);
    if (hit) return hit;
  }
  if (typeof obj.role === "string" || typeof obj.task === "string") {
    return {
      role: typeof obj.role === "string" ? obj.role : undefined,
      task: typeof obj.task === "string" ? obj.task : undefined,
      routingAck: pickRoutingAck(obj),
      subprojectCwd: pickSubprojectCwd(obj),
      shape: "flat",
    };
  }
  return {
    role: undefined,
    task: undefined,
    routingAck: undefined,
    subprojectCwd: undefined,
    shape: "unknown",
  };
}
