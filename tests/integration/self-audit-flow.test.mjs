import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  auditStatePath,
  mergeFindings,
  readAuditState,
  writeAuditState,
} from "../../dist/lib/audit-state.mjs";

const STOP_LINE = "STOP_CONDITION_MET: no new findings \u2265 medium";

test("self-audit state flow: merge, dedup by id, stop reason", async () => {
  const dir = await mkdtemp(join(tmpdir(), "saudit-"));
  const sid = "int-audit-sid";
  const path = auditStatePath(sid, dir);
  const t0 = Date.now();

  try {
    const initial = {
      schema_version: 1,
      session_id: sid,
      created_at: t0,
      last_updated_at: t0,
      current_iteration: 0,
      max_iterations: 3,
      stopped_at: null,
      stop_reason: null,
      findings: [],
    };
    await writeAuditState(path, initial);

    let s = await readAuditState(path);
    assert.ok(s);
    assert.equal(s.findings.length, 0);

    const f1 = {
      id: "issue-a",
      severity: "high",
      file: "src/x.ts",
      line_hint: 1,
      description: "first",
      evidence: "a",
      found_at_iteration: 1,
      resolved: false,
    };
    s = mergeFindings(s, [f1]);
    // mergeFindings does not advance current_iteration; the self-audit skill does after each merge.
    s = { ...s, current_iteration: s.current_iteration + 1 };
    await writeAuditState(path, s);

    const afterFirst = await readAuditState(path);
    assert.equal(afterFirst.findings.length, 1);
    assert.equal(afterFirst.current_iteration, 1);
    assert.ok(!String(JSON.stringify(afterFirst)).includes("STOP"));

    s = afterFirst;
    s = mergeFindings(s, [
      {
        id: "issue-a",
        severity: "high",
        file: "src/x.ts",
        line_hint: 1,
        description: "same id updated",
        evidence: "b",
        found_at_iteration: 2,
        resolved: false,
      },
    ]);
    s = { ...s, current_iteration: s.current_iteration + 1 };
    await writeAuditState(path, s);
    const afterSecond = await readAuditState(path);
    assert.equal(afterSecond.findings.length, 1);
    const only = afterSecond.findings[0];
    assert.equal(only.description, "same id updated");

    const architectTextRound3 = `Summary.\n\n${STOP_LINE}\n`;
    assert.ok(architectTextRound3.includes(STOP_LINE));
    s = afterSecond;
    if (architectTextRound3.includes(STOP_LINE)) {
      s = {
        ...s,
        stop_reason: "stop_condition_met",
        stopped_at: Date.now(),
        last_updated_at: Date.now(),
      };
    }
    await writeAuditState(path, s);
    const final = await readAuditState(path);
    assert.equal(final.stop_reason, "stop_condition_met");
    assert.equal(typeof final.stopped_at, "number");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
