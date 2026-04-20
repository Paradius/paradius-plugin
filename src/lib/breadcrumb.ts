import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { atomicWrite } from "./atomic-write.js";

export interface BreadcrumbInput {
  sessionDir: string;
  role: string;
  taskAbbrev: string;
  acpSessionId: string;
  model: string;
  modeId: string;
  durationMs: number;
  usage: { input: number; output: number; cacheRead: number };
  toolCalls: number;
  stopReason: string;
  errorCode?: string;
  subtaskId?: string;
  decisions?: string[];
}

function padSequence(n: number): string {
  return String(n).padStart(3, "0");
}

export async function writeBreadcrumb(opts: BreadcrumbInput): Promise<string> {
  const breadcrumbsDir = join(opts.sessionDir, "breadcrumbs");
  await mkdir(breadcrumbsDir, { recursive: true });
  const existing = await readdir(breadcrumbsDir);
  const seq = padSequence(existing.filter((f) => f.includes("-dispatch-")).length + 1);
  const iso = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `${seq}-dispatch-${opts.role}-${iso}.md`;
  const fullPath = join(breadcrumbsDir, filename);
  const lines: string[] = [`role: ${opts.role}`, `task: ${opts.taskAbbrev}`];
  if (typeof opts.subtaskId === "string" && opts.subtaskId.length > 0) {
    lines.push(`subtaskId: ${opts.subtaskId}`);
  }
  lines.push(
    `acpSessionId: ${opts.acpSessionId}`,
    `model: ${opts.model}`,
    `modeId: ${opts.modeId}`,
    `durationMs: ${opts.durationMs}`,
    `usage.input: ${opts.usage.input}`,
    `usage.output: ${opts.usage.output}`,
    `usage.cacheRead: ${opts.usage.cacheRead}`,
    `toolCalls: ${opts.toolCalls}`,
    `stopReason: ${opts.stopReason}`,
    `errorCode: ${opts.errorCode ?? ""}`,
  );
  if (Array.isArray(opts.decisions)) {
    for (const d of opts.decisions) {
      if (typeof d !== "string") continue;
      const trimmed = d.trim();
      if (trimmed.length === 0) continue;
      lines.push(`decision: ${trimmed}`);
    }
  }
  const body = lines.join("\n");
  await atomicWrite(fullPath, `${body}\n`);
  return fullPath;
}
