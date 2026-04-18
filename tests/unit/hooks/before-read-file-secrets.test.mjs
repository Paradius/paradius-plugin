import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";

const HOOK = new URL("../../../dist/hooks/before-read-file-secrets.mjs", import.meta.url).pathname;

function run(input) {
  return new Promise((resolve) => {
    const p = spawn("node", [HOOK]);
    let out = "";
    p.stdout.on("data", (c) => {
      out += String(c);
    });
    p.on("exit", (code) => resolve({ code, out }));
    p.stdin.end(JSON.stringify(input));
  });
}

describe("before-read-file-secrets", () => {
  const cases = [
    ["/repo/.env", true],
    ["/repo/.env.local", true],
    ["/repo/config/credentials.yml", true],
    ["/repo/ssh/id_rsa", true],
    ["/repo/ssh/id_dsa", true],
    ["/repo/app/secrets.json", true],
    ["/repo/certs/tls.pem", true],
    ["/repo/certs/tls.key", true],
    ["/repo/README.md", false],
    ["/repo/src/env.ts", false],
  ];
  for (const [path, shouldDeny] of cases) {
    it(`${shouldDeny ? "denies" : "allows"} ${path}`, async () => {
      const { code, out } = await run({ file_path: path });
      assert.equal(code, 0);
      const parsed = out.trim() ? JSON.parse(out.trim()) : {};
      if (shouldDeny) {
        assert.equal(parsed.permission, "deny");
      } else {
        assert.notEqual(parsed.permission, "deny");
      }
    });
  }
});
