import assert from "node:assert/strict";
import { test } from "node:test";
import { DispatchInputSchema } from "../../dist/dispatcher/types.mjs";

test("DispatchInputSchema.decisions accepts ≤50 items ≤1024 chars each", () => {
  const ok = DispatchInputSchema.safeParse({
    role: "implementer",
    task: "x",
    decisions: Array.from({ length: 50 }, (_, i) => `d${i}`),
  });
  assert.equal(ok.success, true);
});

test("DispatchInputSchema rejects 51 decisions", () => {
  const bad = DispatchInputSchema.safeParse({
    role: "implementer",
    task: "x",
    decisions: Array.from({ length: 51 }, (_, i) => `d${i}`),
  });
  assert.equal(bad.success, false);
});

test("DispatchInputSchema rejects oversized decision string", () => {
  const bad = DispatchInputSchema.safeParse({
    role: "implementer",
    task: "x",
    decisions: ["x".repeat(1025)],
  });
  assert.equal(bad.success, false);
});
