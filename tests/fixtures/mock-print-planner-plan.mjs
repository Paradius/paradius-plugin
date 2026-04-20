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
const planPayload = {
  plan: {
    path: ".cursor-session/active-plan-sess/plan.md",
    subtasks: [
      { id: "1.1", title: "First" },
      { id: "1.2", title: "Second" },
    ],
  },
};
const planText = JSON.stringify(planPayload);
setTimeout(() => {
  emit({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text: planText }] },
    session_id: sid,
    timestamp_ms: Date.now(),
  });
  emit({
    type: "result",
    subtype: "success",
    duration_ms: 10,
    is_error: false,
    result: planText,
    session_id: sid,
    usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 },
  });
  process.exit(0);
}, 50);
