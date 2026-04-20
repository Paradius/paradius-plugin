import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DispatchOutputSchema } from "../../dist/dispatcher/types.mjs";

describe("DispatchOutputSchema decisions extension", () => {
  const base = {
    ok: true,
    result: "done",
    session_id: "sess-1",
    duration_ms: 1234,
    usage: { input: 10, output: 20, cacheRead: 0 },
    tool_calls: 3,
    breadcrumb_path: ".cursor-session/sess-1/breadcrumbs/001-dispatch.md",
  };

  it("parses output without decisions (optional)", () => {
    const parsed = DispatchOutputSchema.parse(base);
    assert.equal(parsed.decisions, undefined);
  });

  it("parses output with decisions: [foo, bar]", () => {
    const parsed = DispatchOutputSchema.parse({
      ...base,
      decisions: ["foo", "bar"],
    });
    assert.deepEqual(parsed.decisions, ["foo", "bar"]);
  });

  it('rejects decisions: [""] (min 1 char per element)', () => {
    assert.throws(() =>
      DispatchOutputSchema.parse({
        ...base,
        decisions: [""],
      }),
    );
  });

  it("parses decisions: [] as empty array", () => {
    const parsed = DispatchOutputSchema.parse({
      ...base,
      decisions: [],
    });
    assert.deepEqual(parsed.decisions, []);
  });

  it("rejects decisions as string", () => {
    assert.throws(() =>
      DispatchOutputSchema.parse({
        ...base,
        decisions: "foo",
      }),
    );
  });
});
