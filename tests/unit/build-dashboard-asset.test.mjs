import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("build dashboard asset", () => {
  it("dist/dashboard/index.html exists and is valid UTF-8", () => {
    const p = join(root, "dist/dashboard/index.html");
    const buf = readFileSync(p);
    const t = buf.toString("utf8");
    assert.ok(t.includes("<title>Paradius Analytics</title>"));
  });
});
