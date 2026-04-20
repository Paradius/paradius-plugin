import type { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { type PrintRunInput, PrintStreamEventSchema } from "./print-types.js";
import { type RecordRxLine, type RecordTxRun, normalizeRunInput } from "./record.js";

export class PrintReplayMismatchError extends Error {
  readonly code = "PRINT_REPLAY_MISMATCH" as const;
  constructor(message: string) {
    super(message);
    this.name = "PrintReplayMismatchError";
  }
}

function inputsMatch(a: RecordTxRun["input"], b: RecordTxRun["input"]): boolean {
  return a.prompt === b.prompt && a.model === b.model && a.mode === b.mode;
}

function parseRows(path: string): (RecordTxRun | RecordRxLine)[] {
  const raw = readFileSync(path, "utf8");
  return raw
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RecordTxRun | RecordRxLine);
}

function isTxRun(row: RecordTxRun | RecordRxLine): row is RecordTxRun {
  return row.dir === "tx";
}

function isRxLine(row: RecordTxRun | RecordRxLine): row is RecordRxLine {
  return row.dir === "rx";
}

/**
 * Replays recorded stdout lines into the client (same `event` stream as live agent).
 */
export async function replayPrintRun(
  client: EventEmitter,
  replayPath: string,
  input: PrintRunInput,
): Promise<void> {
  const want = normalizeRunInput(input);
  const rows = parseRows(replayPath);
  let i = 0;
  while (i < rows.length) {
    const row = rows[i];
    if (row && isTxRun(row) && row.kind === "run" && inputsMatch(want, row.input)) {
      i += 1;
      let sawResult = false;
      while (i < rows.length) {
        const next = rows[i];
        if (!next) break;
        if (next.dir === "tx") break;
        if (isRxLine(next)) {
          try {
            const parsed = PrintStreamEventSchema.safeParse(JSON.parse(next.line));
            if (parsed.success) {
              if (parsed.data.type === "result") sawResult = true;
              client.emit("event", parsed.data);
            }
          } catch {
            /* skip bad rx line */
          }
        }
        i += 1;
      }
      client.emit("exit", { code: 0, signal: null });
      if (!sawResult) {
        throw new PrintReplayMismatchError("replay ended without terminal result event");
      }
      return;
    }
    i += 1;
  }
  throw new PrintReplayMismatchError(
    `no matching tx run for prompt/model/mode: ${JSON.stringify(want)}`,
  );
}
