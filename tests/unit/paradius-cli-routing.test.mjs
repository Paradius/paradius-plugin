import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const paradius = join(root, "dist/paradius.mjs");

function run(args) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const errs = [];
    const c = spawn(process.execPath, [paradius, ...args], { cwd: root });
    c.stdout.on("data", (d) => chunks.push(d));
    c.stderr.on("data", (d) => errs.push(d));
    c.on("error", reject);
    c.on("close", (code) => {
      resolve({
        code,
        out: Buffer.concat(chunks).toString("utf8"),
        err: Buffer.concat(errs).toString("utf8"),
      });
    });
  });
}

describe("paradius CLI routing", () => {
  it("usage mentions analytics", async () => {
    const { code, err } = await run([]);
    assert.equal(code, 1);
    assert.ok(err.includes("analytics"));
  });

  it("paradius analytics --help", async () => {
    const { code, out } = await run(["analytics", "--help"]);
    assert.equal(code, 0);
    assert.ok(out.includes("paradius analytics"));
  });
});
