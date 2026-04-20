import assert from "node:assert/strict";
import { test } from "node:test";
import { renderHooks } from "../../../scripts/lib/gen-overview/render-hooks.mjs";

const fixture = {
  entries: [
    {
      event: "beforeMCPExecution",
      hookId: "before-mcp-dispatch",
      command: "node dist/hooks/before-mcp-dispatch.mjs",
      matcher: "paradius_dispatch",
      failClosed: true,
      timeout: 10,
    },
    {
      event: "afterMCPExecution",
      hookId: "after-mcp-dispatch",
      command: "node dist/hooks/after-mcp-dispatch.mjs",
      matcher: "paradius_dispatch",
      failClosed: false,
      timeout: null,
    },
  ],
  failClosedCoverage: { percent: 50, omitting: ["after-mcp-dispatch"] },
};

test("renderHooks emits a markdown table with every entry", () => {
  const out = renderHooks(fixture);
  assert.match(out, /\| Event \| Hook \| Matcher \| failClosed \| Timeout \|/);
  assert.match(
    out,
    /\| beforeMCPExecution \| `before-mcp-dispatch` \| `paradius_dispatch` \| yes \| 10s \|/,
  );
  assert.match(
    out,
    /\| afterMCPExecution \| `after-mcp-dispatch` \| `paradius_dispatch` \| no \| — \|/,
  );
});

test("renderHooks reports failClosed coverage line", () => {
  const out = renderHooks(fixture);
  assert.match(out, /\*\*failClosed coverage: 50%\*\*/);
  assert.match(out, /omitting: `after-mcp-dispatch`/);
});
