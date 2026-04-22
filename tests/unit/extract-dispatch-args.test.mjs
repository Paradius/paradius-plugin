import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { extractDispatchArgs } from "../../dist/lib/dispatch-args.mjs";

describe("extractDispatchArgs", () => {
  it("recognizes wrapped shape (Cursor legacy)", () => {
    const out = extractDispatchArgs({
      tool_input: { role: "implementer", task: "do X" },
      tool_name: "paradius_dispatch",
    });
    assert.equal(out.shape, "wrapped");
    assert.equal(out.role, "implementer");
    assert.equal(out.task, "do X");
  });

  it("recognizes flat shape (Cursor 2025+)", () => {
    const out = extractDispatchArgs({ role: "planner", task: "draft plan" });
    assert.equal(out.shape, "flat");
    assert.equal(out.role, "planner");
    assert.equal(out.task, "draft plan");
  });

  it("prefers wrapped when both shapes are present (wrapped has role/task)", () => {
    const out = extractDispatchArgs({
      tool_input: { role: "implementer" },
      role: "planner",
    });
    assert.equal(out.shape, "wrapped");
    assert.equal(out.role, "implementer");
  });

  it("returns unknown on empty object", () => {
    const out = extractDispatchArgs({});
    assert.equal(out.shape, "unknown");
    assert.equal(out.role, undefined);
    assert.equal(out.task, undefined);
  });

  it("returns unknown for null / non-object input", () => {
    assert.equal(extractDispatchArgs(null).shape, "unknown");
    assert.equal(extractDispatchArgs("string").shape, "unknown");
    assert.equal(extractDispatchArgs(42).shape, "unknown");
  });

  it("returns unknown when tool_input exists but lacks role/task", () => {
    const out = extractDispatchArgs({ tool_input: { foo: "bar" } });
    assert.equal(out.shape, "unknown");
  });

  it("handles partial flat shape: role only", () => {
    const out = extractDispatchArgs({ role: "implementer" });
    assert.equal(out.shape, "flat");
    assert.equal(out.role, "implementer");
    assert.equal(out.task, undefined);
  });

  it("ignores non-string role / task values", () => {
    const out = extractDispatchArgs({ role: 123, task: ["array"] });
    assert.equal(out.shape, "unknown");
  });

  it("recognizes wrapped-string shape (Cursor ≥ 2026-04)", () => {
    const out = extractDispatchArgs({
      tool_name: "paradius_dispatch",
      tool_input: JSON.stringify({ role: "explore", task: "scan repo" }),
    });
    assert.equal(out.shape, "wrapped-string");
    assert.equal(out.role, "explore");
    assert.equal(out.task, "scan repo");
  });

  it("returns unknown when tool_input is a non-JSON string", () => {
    const out = extractDispatchArgs({ tool_input: "not json" });
    assert.equal(out.shape, "unknown");
  });

  it("returns unknown when tool_input is valid JSON without role/task", () => {
    const out = extractDispatchArgs({ tool_input: JSON.stringify({ foo: "bar" }) });
    assert.equal(out.shape, "unknown");
  });

  it("handles wrapped-string with partial fields (task only)", () => {
    const out = extractDispatchArgs({ tool_input: JSON.stringify({ task: "only task" }) });
    assert.equal(out.shape, "wrapped-string");
    assert.equal(out.role, undefined);
    assert.equal(out.task, "only task");
  });

  it("extracts routing_ack from wrapped shape", () => {
    const out = extractDispatchArgs({
      tool_input: {
        role: "implementer",
        task: "x",
        routing_ack: "orchestrator:pattern-2",
      },
    });
    assert.equal(out.routingAck, "orchestrator:pattern-2");
  });

  it("extracts routing_ack from wrapped-string shape", () => {
    const out = extractDispatchArgs({
      tool_input: JSON.stringify({
        role: "implementer",
        task: "x",
        routing_ack: "fast-exit:tiny",
      }),
    });
    assert.equal(out.routingAck, "fast-exit:tiny");
  });

  it("accepts routingAck camelCase alias", () => {
    const out = extractDispatchArgs({
      role: "implementer",
      task: "x",
      routingAck: "orchestrator:camel",
    });
    assert.equal(out.routingAck, "orchestrator:camel");
  });

  it("extracts subproject_cwd from wrapped shape", () => {
    const out = extractDispatchArgs({
      tool_input: {
        role: "flutter-app-builder",
        task: "refactor",
        subproject_cwd: "/abs/flo",
      },
    });
    assert.equal(out.subprojectCwd, "/abs/flo");
  });

  it("returns undefined routing_ack when absent", () => {
    const out = extractDispatchArgs({ role: "implementer", task: "x" });
    assert.equal(out.routingAck, undefined);
    assert.equal(out.subprojectCwd, undefined);
  });
});
