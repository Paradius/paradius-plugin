import type { Usage } from "../config/budget.js";
import { EDIT_KINDS } from "./permissions.js";
import { type PrintStreamEvent, toolCallKind } from "./print-types.js";

export interface StreamAccumulator {
  text: string;
  toolCalls: number;
  editDetected: boolean;
  usage: Usage | null;
  sessionId: string | null;
  stopReason: "success" | "error" | null;
}

export function createStreamAccumulator(opts: { readonly: boolean }): {
  accumulator: StreamAccumulator;
  handleEvent(evt: PrintStreamEvent): { cancelRequested: boolean };
} {
  const seenToolCalls = new Set<string>();
  const accumulator: StreamAccumulator = {
    text: "",
    toolCalls: 0,
    editDetected: false,
    usage: null,
    sessionId: null,
    stopReason: null,
  };
  return {
    accumulator,
    handleEvent(evt) {
      switch (evt.type) {
        case "system":
          accumulator.sessionId = evt.session_id;
          return { cancelRequested: false };
        case "assistant": {
          if (evt.timestamp_ms !== undefined) {
            for (const block of evt.message.content) {
              if (block.type === "text") accumulator.text += block.text;
            }
          }
          return { cancelRequested: false };
        }
        case "tool_call": {
          if (evt.subtype === "started" && !seenToolCalls.has(evt.call_id)) {
            seenToolCalls.add(evt.call_id);
            accumulator.toolCalls += 1;
            const kind = toolCallKind(evt);
            if (EDIT_KINDS.has(kind)) {
              accumulator.editDetected = true;
              return { cancelRequested: opts.readonly };
            }
          }
          return { cancelRequested: false };
        }
        case "result": {
          accumulator.stopReason = evt.subtype;
          if (evt.usage) {
            accumulator.usage = {
              input: evt.usage.inputTokens ?? 0,
              output: evt.usage.outputTokens ?? 0,
              cacheRead: evt.usage.cacheReadTokens ?? 0,
            };
          }
          if (!accumulator.text && evt.result) accumulator.text = evt.result;
          return { cancelRequested: false };
        }
        case "user":
          return { cancelRequested: false };
        default:
          return { cancelRequested: false };
      }
    },
  };
}
