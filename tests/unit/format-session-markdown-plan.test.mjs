import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatSessionMarkdown } from "../../dist/lib/session-reconstruction.mjs";

const base = {
  sessionId: "s1",
  startedAt: "2026-01-01T00:00:00.000Z",
  lastActivity: "2026-01-01T01:00:00.000Z",
  status: "active",
  dispatches: [],
  budget: { tokensIn: 0, tokensOut: 0 },
  lastN: [],
  decisions: [],
};

describe("formatSessionMarkdown active plan sections", () => {
  it("without activePlan — no Active plan / Plan content sections", () => {
    const md = formatSessionMarkdown(base);
    assert.ok(!md.includes("## Active plan"));
    assert.ok(!md.includes("## Plan content"));
  });

  it("with activePlan and planContent — includes sections and table", () => {
    const md = formatSessionMarkdown({
      ...base,
      activePlan: {
        path: ".cursor-session/s1/plan.md",
        planner_dispatch_id: "d1",
        subtasks: [
          { id: "1.1", title: "A", status: "done", decisions: [] },
          { id: "1.2", title: "B", status: "pending", decisions: [] },
        ],
      },
      planContent: "# Plan body",
      currentSubtaskId: "1.2",
    });
    assert.ok(md.includes("## Active plan"));
    assert.ok(md.includes("## Plan content"));
    assert.ok(md.includes("| 1.1 | A | done |"));
    assert.ok(md.includes("# Plan body"));
    assert.ok(md.includes("**Current subtask**: 1.2"));
  });

  it("with activePlan but no planContent — Plan content shows placeholder", () => {
    const md = formatSessionMarkdown({
      ...base,
      activePlan: {
        path: "p.md",
        planner_dispatch_id: "d1",
        subtasks: [{ id: "z", title: "Z", status: "pending", decisions: [] }],
      },
      currentSubtaskId: "z",
    });
    assert.ok(md.includes("## Plan content"));
    assert.ok(md.includes("_plan.md not found_"));
  });

  it("table rows match subtasks", () => {
    const md = formatSessionMarkdown({
      ...base,
      activePlan: {
        path: "p.md",
        planner_dispatch_id: "d1",
        subtasks: [
          { id: "a", title: "Ta", status: "in_flight", decisions: [] },
          { id: "b", title: "Tb", status: "failed", decisions: [] },
        ],
      },
    });
    assert.ok(md.includes("| a | Ta | in_flight |"));
    assert.ok(md.includes("| b | Tb | failed |"));
  });

  it("Current subtask all done when currentSubtaskId undefined", () => {
    const md = formatSessionMarkdown({
      ...base,
      activePlan: {
        path: "p.md",
        planner_dispatch_id: "d1",
        subtasks: [{ id: "a", title: "A", status: "done", decisions: [] }],
      },
      currentSubtaskId: undefined,
    });
    assert.ok(md.includes("**Current subtask**: all done"));
  });
});
