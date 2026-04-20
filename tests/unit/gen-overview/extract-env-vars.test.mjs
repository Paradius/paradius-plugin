import assert from "node:assert/strict";
import { test } from "node:test";
import { extractEnvVars } from "../../../scripts/lib/gen-overview/extract-env-vars.mjs";

test("extractEnvVars discovers PARADIUS_SESSION_ID", async () => {
  const vars = await extractEnvVars();
  const sid = vars.find((v) => v.name === "PARADIUS_SESSION_ID");
  assert.ok(sid, "PARADIUS_SESSION_ID found");
  assert.ok(sid.readers.length > 0, "at least one reader");
});

test("extractEnvVars discovers PARADIUS_DASHBOARD_PORT", async () => {
  const vars = await extractEnvVars();
  const port = vars.find((v) => v.name === "PARADIUS_DASHBOARD_PORT");
  assert.ok(port);
});

test("extractEnvVars lists readers by file", async () => {
  const vars = await extractEnvVars();
  for (const v of vars) {
    for (const r of v.readers) {
      assert.match(r, /^dist\//, "readers are dist-relative paths");
    }
  }
});
