import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { access, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeSessionDone } from "../../dist/lib/session-complete.mjs";

describe("writeSessionDone", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-session-complete-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes .session.done at <sessionDir>/.session.done and returns that path", async () => {
    const returned = await writeSessionDone(root);
    const expected = join(root, ".session.done");
    assert.equal(returned, expected);
    const st = await stat(expected);
    assert.ok(st.isFile(), "expected .session.done to be a regular file");
  });

  it("is idempotent (overwrites on second call without error)", async () => {
    const first = await writeSessionDone(root, { outcome: "other" });
    const second = await writeSessionDone(root, { outcome: "gates-passed" });
    assert.equal(first, second);
    const body = JSON.parse(await readFile(second, "utf8"));
    assert.equal(body.outcome, "gates-passed");
  });

  it("default body has version 1, completed_at ISO string and outcome 'other'", async () => {
    const markerPath = await writeSessionDone(root);
    const raw = await readFile(markerPath, "utf8");
    const body = JSON.parse(raw);
    assert.equal(body.version, 1);
    assert.equal(typeof body.completed_at, "string");
    assert.ok(
      !Number.isNaN(Date.parse(body.completed_at)),
      `completed_at should parse as a date: ${body.completed_at}`,
    );
    assert.equal(body.outcome, "other");
  });

  it("records outcome 'gates-passed' when provided", async () => {
    const markerPath = await writeSessionDone(root, { outcome: "gates-passed" });
    const body = JSON.parse(await readFile(markerPath, "utf8"));
    assert.equal(body.outcome, "gates-passed");
  });

  it("includes note when provided and omits it when not provided", async () => {
    const withNotePath = await writeSessionDone(root, { note: "closed after Gate B" });
    const withNote = JSON.parse(await readFile(withNotePath, "utf8"));
    assert.equal(withNote.note, "closed after Gate B");

    const without = await writeSessionDone(root);
    const withoutBody = JSON.parse(await readFile(without, "utf8"));
    assert.equal(
      Object.hasOwn(withoutBody, "note"),
      false,
      "note should be absent when not provided",
    );
  });

  it("creates parent directory if it does not exist", async () => {
    const nested = join(root, "nested", randomBytes(4).toString("hex"));
    const markerPath = await writeSessionDone(nested, { outcome: "user-closed" });
    await access(markerPath);
    const body = JSON.parse(await readFile(markerPath, "utf8"));
    assert.equal(body.outcome, "user-closed");
  });
});
