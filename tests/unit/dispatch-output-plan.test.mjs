import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DispatchOutputSchema } from "../../dist/dispatcher/types.mjs";

describe("DispatchOutputSchema plan extension", () => {
  const base = {
    ok: true,
    result: "done",
    session_id: "sess-1",
    duration_ms: 1234,
    usage: { input: 10, output: 20, cacheRead: 0 },
    tool_calls: 3,
    breadcrumb_path: ".cursor-session/sess-1/breadcrumbs/001-dispatch.md",
  };

  it("parses output without plan (optional)", () => {
    const parsed = DispatchOutputSchema.parse(base);
    assert.equal(parsed.plan, undefined);
  });

  it("parses output with plan { path, subtasks: [{id, title}, ...] }", () => {
    const withPlan = {
      ...base,
      plan: {
        path: ".cursor-session/sess-1/plan.md",
        subtasks: [
          { id: "1.1", title: "First" },
          { id: "1.2", title: "Second" },
        ],
      },
    };
    const parsed = DispatchOutputSchema.parse(withPlan);
    assert.equal(parsed.plan.path, ".cursor-session/sess-1/plan.md");
    assert.equal(parsed.plan.subtasks.length, 2);
    assert.equal(parsed.plan.subtasks[0].id, "1.1");
    assert.equal(parsed.plan.subtasks[0].title, "First");
  });

  it("rejects plan.subtasks empty array (min 1)", () => {
    assert.throws(() =>
      DispatchOutputSchema.parse({
        ...base,
        plan: { path: ".cursor-session/sess-1/plan.md", subtasks: [] },
      }),
    );
  });

  it("rejects empty-string plan.path", () => {
    assert.throws(() =>
      DispatchOutputSchema.parse({
        ...base,
        plan: { path: "", subtasks: [{ id: "1.1", title: "x" }] },
      }),
    );
  });
});
