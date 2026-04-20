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
const payload = {
  plan: {
    path: ".cursor-session/ps-bc-sess/plan.md",
    subtasks: [{ id: "1.1", title: "A" }],
  },
  decisions: ["Chose REST over GraphQL"],
};
const body = `\`\`\`json\n${JSON.stringify(payload)}\n\`\`\`\n`;
setTimeout(() => {
  emit({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text: body }] },
    session_id: sid,
    timestamp_ms: Date.now(),
  });
  emit({
    type: "result",
    subtype: "success",
    duration_ms: 10,
    is_error: false,
    result: body,
    session_id: sid,
    usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0 },
  });
  process.exit(0);
}, 50);
