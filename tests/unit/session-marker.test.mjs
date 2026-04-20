import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import {
  SESSION_DONE_FILENAME,
  readSessionMarker,
  writeSessionMarker,
} from "../../dist/lib/session-marker.mjs";

let dir;
beforeEach(async () => {
  dir = join(tmpdir(), `paradius-sm-${Date.now()}-${Math.random()}`);
  await mkdir(dir, { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("writeSessionMarker writes a JSON file with version:1", async () => {
  const p = await writeSessionMarker(dir, {
    outcome: "gates-passed",
    note: "all green",
    dispatch_stats: { ok: 5, fail: 0, trunc: 0, running: 0 },
    gate_evidence: {
      reviewer_breadcrumbs: ["007_code-reviewer.md"],
      verifier_breadcrumbs: ["008_verifier.md"],
    },
  });
  assert.equal(p, join(dir, SESSION_DONE_FILENAME));
  const parsed = JSON.parse(await readFile(p, "utf8"));
  assert.equal(parsed.version, 1);
  assert.equal(parsed.outcome, "gates-passed");
  assert.equal(typeof parsed.completed_at, "string");
  assert.match(parsed.completed_at, /^\d{4}-\d{2}-\d{2}T/);
});

test("readSessionMarker parses structured marker", async () => {
  await writeSessionMarker(dir, {
    outcome: "user-closed",
    dispatch_stats: { ok: 3, fail: 0, trunc: 0, running: 0 },
    gate_evidence: null,
  });
  const m = await readSessionMarker(dir);
  assert.equal(m.kind, "structured");
  assert.equal(m.data.outcome, "user-closed");
});

test("readSessionMarker treats empty file as corrupt", async () => {
  await writeFile(join(dir, SESSION_DONE_FILENAME), "");
  const m = await readSessionMarker(dir);
  assert.equal(m.kind, "corrupt");
  assert.match(m.error, /empty marker file/i);
});

test("readSessionMarker returns absent when file missing", async () => {
  const m = await readSessionMarker(dir);
  assert.equal(m.kind, "absent");
});

test("readSessionMarker reports corrupt on non-JSON content", async () => {
  await writeFile(join(dir, SESSION_DONE_FILENAME), "garbage{");
  const m = await readSessionMarker(dir);
  assert.equal(m.kind, "corrupt");
  assert.match(m.error, /JSON|parse/i);
});
