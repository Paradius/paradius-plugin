import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  auditStatePath,
  mergeFindings,
  readAuditState,
  writeAuditState,
} from "../../dist/lib/audit-state.mjs";

describe("audit-state", () => {
  /** @type {string} */
  let dir;
  const sid = "test-audit-sid";

  afterEach(async () => {
    if (dir) {
      const { rm } = await import("node:fs/promises");
      await rm(dir, { recursive: true, force: true });
      dir = "";
    }
  });

  /** @returns {import('../../dist/lib/audit-state.mjs').AuditStateV1} */
  function sampleState(overrides = {}) {
    const now = Date.now();
    return {
      schema_version: 1,
      session_id: sid,
      created_at: now,
      last_updated_at: now,
      current_iteration: 0,
      max_iterations: 5,
      stopped_at: null,
      stop_reason: null,
      findings: [
        {
          id: "f-1",
          severity: "high",
          file: "src/foo.ts",
          line_hint: 10,
          description: "issue",
          evidence: "snippet",
          found_at_iteration: 0,
          resolved: false,
        },
      ],
      ...overrides,
    };
  }

  it("readAuditState returns null when file missing", async () => {
    dir = mkdtempSync(join(tmpdir(), "aud-"));
    const p = auditStatePath(sid, dir);
    const row = await readAuditState(p);
    assert.equal(row, null);
  });

  it("readAuditState returns null on corrupt JSON (no throw)", async () => {
    dir = mkdtempSync(join(tmpdir(), "aud-"));
    const p = auditStatePath(sid, dir);
    mkdirSync(join(dir, sid), { recursive: true });
    writeFileSync(p, "{ not json");
    const row = await readAuditState(p);
    assert.equal(row, null);
  });

  it("writeAuditState persists and round-trips", async () => {
    dir = mkdtempSync(join(tmpdir(), "aud-"));
    const p = auditStatePath(sid, dir);
    const state = sampleState();
    await writeAuditState(p, state);
    assert.ok(existsSync(p));
    const row = await readAuditState(p);
    assert.ok(row);
    assert.equal(row.findings[0].id, "f-1");
  });

  it("mergeFindings deduplicates by id (later wins)", () => {
    const state = sampleState({
      findings: [
        {
          id: "a",
          severity: "low",
          file: "x.ts",
          line_hint: null,
          description: "first",
          evidence: "",
          found_at_iteration: 0,
          resolved: false,
        },
        {
          id: "b",
          severity: "medium",
          file: "y.ts",
          line_hint: 2,
          description: "b",
          evidence: "",
          found_at_iteration: 0,
          resolved: false,
        },
      ],
    });
    const merged = mergeFindings(state, [
      {
        id: "a",
        severity: "critical",
        file: "x.ts",
        line_hint: 1,
        description: "second",
        evidence: "e",
        found_at_iteration: 1,
        resolved: true,
      },
    ]);
    const a = merged.findings.find((f) => f.id === "a");
    assert.ok(a);
    assert.equal(a.description, "second");
    assert.equal(a.severity, "critical");
    assert.equal(merged.findings.length, 2);
    assert.ok(merged.last_updated_at >= state.last_updated_at);
    assert.equal(merged.current_iteration, state.current_iteration);
  });
});
