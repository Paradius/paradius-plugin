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
setTimeout(() => {
  process.exit(1);
}, 30);
