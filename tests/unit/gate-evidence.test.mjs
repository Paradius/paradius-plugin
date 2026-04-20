import assert from "node:assert/strict";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scanGateEvidence } from "../../dist/lib/gate-evidence.mjs";

async function mkSession(files) {
  const base = join(tmpdir(), `paradius-ge-${Date.now()}-${Math.random()}`);
  await mkdir(join(base, "breadcrumbs"), { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(base, "breadcrumbs", name), content);
  }
  return base;
}

test("scanGateEvidence requires reviewer + verifier", async () => {
  const dir = await mkSession({
    "001_implementer.md": "---\nrole: implementer\n---\n",
    "002_code-reviewer.md": "---\nrole: code-reviewer\n---\nok",
    "003_verifier.md": "---\nrole: verifier\n---\ngreen",
  });
  const ev = await scanGateEvidence(dir);
  assert.equal(ev.sufficient, true);
  assert.deepEqual(ev.reviewer_breadcrumbs, ["002_code-reviewer.md"]);
  assert.deepEqual(ev.verifier_breadcrumbs, ["003_verifier.md"]);
  await rm(dir, { recursive: true });
});

test("scanGateEvidence is insufficient when reviewer missing", async () => {
  const dir = await mkSession({
    "001_verifier.md": "---\nrole: verifier\n---",
  });
  const ev = await scanGateEvidence(dir);
  assert.equal(ev.sufficient, false);
  assert.deepEqual(ev.reviewer_breadcrumbs, []);
  await rm(dir, { recursive: true });
});

test("scanGateEvidence recognizes kotlin-spring/flutter reviewer variants", async () => {
  const dir = await mkSession({
    "001_kotlin-spring-code-reviewer.md": "---\nrole: kotlin-spring-code-reviewer\n---",
    "002_verifier.md": "---\nrole: verifier\n---",
  });
  const ev = await scanGateEvidence(dir);
  assert.equal(ev.sufficient, true);
  assert.ok(ev.reviewer_breadcrumbs.some((n) => /kotlin-spring/.test(n)));
  await rm(dir, { recursive: true });
});

test("scanGateEvidence returns empty when no breadcrumbs dir", async () => {
  const dir = join(tmpdir(), `paradius-ge-empty-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  const ev = await scanGateEvidence(dir);
  assert.equal(ev.sufficient, false);
  assert.deepEqual(ev.reviewer_breadcrumbs, []);
  assert.deepEqual(ev.verifier_breadcrumbs, []);
  await rm(dir, { recursive: true });
});
