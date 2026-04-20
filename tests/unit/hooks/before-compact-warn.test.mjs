import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/before-compact-warn.mjs", import.meta.url).pathname;

describe("before-compact-warn", () => {
  it("emits user_message, never denies", async () => {
    const { out, code } = await new Promise((r) => {
      const p = spawn("node", [HOOK]);
      let o = "";
      p.stdout.on("data", (c) => {
        o += String(c);
      });
      p.on("exit", (c) => r({ out: o, code: c }));
      p.stdin.end("{}");
    });
    assert.equal(code, 0);
    const parsed = JSON.parse(out.trim());
    assert.match(parsed.user_message, /compact/i);
    assert.equal(parsed.permission, undefined);
  });
});
