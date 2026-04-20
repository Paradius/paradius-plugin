import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { PrintRunInput } from "./print-types.js";

export interface RecordTxRun {
  dir: "tx";
  ts: string;
  kind: "run";
  input: { prompt: string; model: string; mode: "plan" | "ask" | null };
  argv: string[];
}

export interface RecordRxLine {
  dir: "rx";
  ts: string;
  line: string;
}

export function normalizeRunInput(input: PrintRunInput): RecordTxRun["input"] {
  return {
    prompt: input.prompt.trim(),
    model: input.model,
    mode: input.mode ?? null,
  };
}

export function appendRecordRow(path: string, row: RecordTxRun | RecordRxLine): void {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify(row)}\n`, { flag: "a" });
}
