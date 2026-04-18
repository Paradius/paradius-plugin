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
    type: "tool_call",
    subtype: "started",
    call_id: "t1",
    tool_call: { editToolCall: { args: { path: "/tmp/x" } } },
    session_id: sid,
    timestamp_ms: Date.now(),
  });
}, 20);
setTimeout(() => process.exit(0), 5000);
