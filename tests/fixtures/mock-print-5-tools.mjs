#!/usr/bin/env node
import { randomUUID } from "node:crypto";

const sid = randomUUID();
const emit = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);

emit({
  type: "system",
  subtype: "init",
  session_id: sid,
  model: "Mock",
  permissionMode: "default",
});

for (let i = 0; i < 5; i++) {
  emit({
    type: "tool_call",
    subtype: "started",
    call_id: `call-${i}`,
    tool_call: { readToolCall: { path: `/tmp/f${i}` } },
    session_id: sid,
    timestamp_ms: Date.now(),
  });
}

emit({
  type: "result",
  subtype: "success",
  duration_ms: 10,
  is_error: false,
  result: "done",
  session_id: sid,
  usage: {
    inputTokens: 10,
    outputTokens: 5,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  },
});

process.exit(0);
