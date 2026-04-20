import assert from "node:assert/strict";
import { test } from "node:test";
import {
  McpDispatchStdinSchema,
  ReadFileStdinSchema,
  ShellStdinSchema,
} from "../../dist/hooks/hook-schemas.mjs";

test("ShellStdinSchema accepts valid payload", () => {
  const r = ShellStdinSchema.safeParse({ command: "git status", cwd: "/w" });
  assert.equal(r.success, true);
});

test("ShellStdinSchema rejects non-string command", () => {
  const r = ShellStdinSchema.safeParse({ command: 123, cwd: "/w" });
  assert.equal(r.success, false);
});

test("ReadFileStdinSchema accepts object with file_path", () => {
  const r = ReadFileStdinSchema.safeParse({ file_path: "/a/b" });
  assert.equal(r.success, true);
});

test("McpDispatchStdinSchema accepts envelope shape", () => {
  const r = McpDispatchStdinSchema.safeParse({
    tool_name: "paradius_dispatch",
    tool_input: { role: "implementer", task: "x" },
  });
  assert.equal(r.success, true);
});
