#!/usr/bin/env node
import { randomUUID } from "node:crypto";
const sid = randomUUID();
const emit = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
process.stdout.write("oops markdown line\n");
emit({
  type: "result",
  subtype: "success",
  duration_ms: 1,
  is_error: false,
  result: "ok",
  session_id: sid,
  usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 },
});
process.exit(0);
