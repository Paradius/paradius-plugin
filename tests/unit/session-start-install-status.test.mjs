import assert from "node:assert/strict";
import { test } from "node:test";
import { renderInstallStatusLine } from "../../dist/hooks/install-status-render.mjs";

test("renders 'fresh' when installed_sha matches head", () => {
  const sha = "a".repeat(40);
  const line = renderInstallStatusLine({
    kind: "present",
    installed_sha: sha,
    head_sha: sha,
    tool_version: "2.0.0",
  });
  assert.match(line, /install: fresh/);
  assert.match(line, /2\.0\.0/);
});

test("renders 'stale' with commit delta when they differ", () => {
  const line = renderInstallStatusLine({
    kind: "present",
    installed_sha: "a".repeat(40),
    head_sha: "b".repeat(40),
    tool_version: "2.0.0",
    behind: 3,
  });
  assert.match(line, /install: stale/);
  assert.match(line, /behind=3/);
});

test("renders 'unknown' when install-state absent", () => {
  const line = renderInstallStatusLine({ kind: "absent" });
  assert.match(line, /install: unknown/);
});
