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
emit({
  type: "user",
  message: { role: "user", content: [{ type: "text", text: "hi" }] },
  session_id: sid,
});
setTimeout(() => {
  emit({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text: "Mock " }] },
    session_id: sid,
    timestamp_ms: Date.now(),
  });
  emit({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text: "response." }] },
    session_id: sid,
    timestamp_ms: Date.now(),
  });
  emit({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text: "Mock response." }] },
    session_id: sid,
  });
  emit({
    type: "result",
    subtype: "success",
    duration_ms: 10,
    is_error: false,
    result: "Mock response.",
    session_id: sid,
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 5, cacheWriteTokens: 0 },
  });
  process.exit(0);
}, 50);
