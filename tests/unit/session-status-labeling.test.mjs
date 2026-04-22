import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeSessionStatus } from "../../dist/lib/metrics-queries.mjs";

const NOW = new Date("2026-04-22T12:00:00.000Z").getTime();
const FIVE = 5 * 60 * 1000;

describe("computeSessionStatus (transition table)", () => {
  it("row 1: completed via .session.done marker wins over activity", () => {
    const st = computeSessionStatus(
      {
        lastTs: "2026-04-22T12:00:00.000Z",
        hasBadEndStatus: true,
        hasDisruptedDispatch: true,
      },
      true,
      NOW,
    );
    assert.equal(st, "done");
  });

  it("row 2: fail end is always disrupted", () => {
    const st = computeSessionStatus(
      {
        lastTs: "2026-04-22T11:59:00.000Z",
        hasBadEndStatus: true,
        hasDisruptedDispatch: false,
      },
      false,
      NOW,
    );
    assert.equal(st, "disrupted");
  });

  it("row 3: all-ok, last event within 5m → running", () => {
    const st = computeSessionStatus(
      {
        lastTs: "2026-04-22T11:57:00.000Z",
        hasBadEndStatus: false,
        hasDisruptedDispatch: false,
      },
      false,
      NOW,
    );
    assert.equal(st, "running");
  });

  it("row 4: all-ok, idle beyond 5m → idle", () => {
    const st = computeSessionStatus(
      {
        lastTs: "2026-04-22T10:00:00.000Z",
        hasBadEndStatus: false,
        hasDisruptedDispatch: false,
      },
      false,
      NOW,
    );
    assert.equal(st, "idle");
  });

  it("row 5: trunc dispatch row, still fresh → running (not disrupted)", () => {
    const last = new Date(NOW - (FIVE - 60_000)).toISOString();
    const st = computeSessionStatus(
      {
        lastTs: last,
        hasBadEndStatus: false,
        hasDisruptedDispatch: true,
      },
      false,
      NOW,
    );
    assert.equal(st, "running");
  });

  it("trunc dispatch row, stale → disrupted", () => {
    const st = computeSessionStatus(
      {
        lastTs: "2026-04-20T10:00:00.000Z",
        hasBadEndStatus: false,
        hasDisruptedDispatch: true,
      },
      false,
      NOW,
    );
    assert.equal(st, "disrupted");
  });
});
