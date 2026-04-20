import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { writeBreadcrumb } from "../../dist/lib/breadcrumb.mjs";
import { reconstruct } from "../../dist/lib/session-reconstruction.mjs";

const baseOpts = (sessionDir) => ({
  sessionDir,
  role: "implementer",
  taskAbbrev: "extend breadcrumbs",
  acpSessionId: "sid-xyz",
  model: "gpt-5-mini[]",
  modeId: "agent",
  durationMs: 5,
  usage: { input: 10, output: 20, cacheRead: 0 },
  toolCalls: 2,
  stopReason: "end_turn",
});

describe("writeBreadcrumb subtaskId", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-subtask-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("omits subtaskId line when option not provided", async () => {
    const p = await writeBreadcrumb(baseOpts(root));
    const body = await readFile(p, "utf8");
    assert.ok(!body.includes("subtaskId:"), `body should not contain 'subtaskId:' — got:\n${body}`);
  });

  it("writes subtaskId line when provided", async () => {
    const p = await writeBreadcrumb({ ...baseOpts(root), subtaskId: "2.1" });
    const body = await readFile(p, "utf8");
    assert.match(body, /^subtaskId: 2\.1$/m);
  });

  it("omits subtaskId line when empty string", async () => {
    const p = await writeBreadcrumb({ ...baseOpts(root), subtaskId: "" });
    const body = await readFile(p, "utf8");
    assert.ok(!body.includes("subtaskId:"), `body should not contain 'subtaskId:' — got:\n${body}`);
  });

  it("places subtaskId line between task and acpSessionId", async () => {
    const p = await writeBreadcrumb({ ...baseOpts(root), subtaskId: "planner-setup" });
    const body = await readFile(p, "utf8");
    const lines = body.split("\n");
    const taskIdx = lines.findIndex((l) => l.startsWith("task:"));
    const subtaskIdx = lines.findIndex((l) => l.startsWith("subtaskId:"));
    const acpIdx = lines.findIndex((l) => l.startsWith("acpSessionId:"));
    assert.ok(taskIdx >= 0, "task: line missing");
    assert.ok(subtaskIdx >= 0, "subtaskId: line missing");
    assert.ok(acpIdx >= 0, "acpSessionId: line missing");
    assert.ok(
      taskIdx < subtaskIdx && subtaskIdx < acpIdx,
      `expected task(${taskIdx}) < subtaskId(${subtaskIdx}) < acpSessionId(${acpIdx})`,
    );
  });
});

describe("writeBreadcrumb decisions", () => {
  let root;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-decisions-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("omits decision lines when option not provided", async () => {
    const p = await writeBreadcrumb(baseOpts(root));
    const body = await readFile(p, "utf8");
    assert.ok(
      !/^\s*decision:/im.test(body),
      `body should have no 'decision:' lines — got:\n${body}`,
    );
  });

  it("writes one decision line per entry, in order", async () => {
    const p = await writeBreadcrumb({
      ...baseOpts(root),
      decisions: ["Use Redis pool of 8", "Defer pagination"],
    });
    const body = await readFile(p, "utf8");
    const decisionLines = body
      .split("\n")
      .filter((l) => /^\s*decision:/i.test(l))
      .map((l) => l.replace(/^\s*decision:\s*/i, "").trim());
    assert.deepEqual(decisionLines, ["Use Redis pool of 8", "Defer pagination"]);
  });

  it("places decision lines after errorCode", async () => {
    const p = await writeBreadcrumb({
      ...baseOpts(root),
      decisions: ["first", "second"],
    });
    const body = await readFile(p, "utf8");
    const lines = body.split("\n");
    const errorIdx = lines.findIndex((l) => l.startsWith("errorCode:"));
    const firstDecisionIdx = lines.findIndex((l) => /^\s*decision:/i.test(l));
    assert.ok(errorIdx >= 0, "errorCode: line missing");
    assert.ok(firstDecisionIdx >= 0, "decision: line missing");
    assert.ok(
      errorIdx < firstDecisionIdx,
      `expected errorCode(${errorIdx}) < first decision(${firstDecisionIdx})`,
    );
  });

  it("filters empty and whitespace-only entries silently", async () => {
    const p = await writeBreadcrumb({
      ...baseOpts(root),
      decisions: ["real", "", "  ", "real 2"],
    });
    const body = await readFile(p, "utf8");
    const decisionLines = body.split("\n").filter((l) => /^\s*decision:/i.test(l));
    assert.equal(decisionLines.length, 2, `expected 2 decision lines, got:\n${body}`);
    const texts = decisionLines.map((l) => l.replace(/^\s*decision:\s*/i, "").trim());
    assert.deepEqual(texts, ["real", "real 2"]);
  });

  it("decisions are picked up end-to-end by reconstruct()", async () => {
    const workspaceRoot = await mkdtemp(join(tmpdir(), "paradius-recon-"));
    try {
      const sessionId = "test-session-decisions";
      const sessionDirPath = join(workspaceRoot, ".cursor-session", sessionId);
      await writeBreadcrumb({
        ...baseOpts(sessionDirPath),
        decisions: ["decide alpha", "decide beta"],
      });
      const summary = await reconstruct(sessionId, { cwd: workspaceRoot });
      assert.ok(
        summary.decisions.includes("decide alpha"),
        `missing 'decide alpha' — got: ${JSON.stringify(summary.decisions)}`,
      );
      assert.ok(
        summary.decisions.includes("decide beta"),
        `missing 'decide beta' — got: ${JSON.stringify(summary.decisions)}`,
      );
    } finally {
      await rm(workspaceRoot, { recursive: true, force: true });
    }
  });
});
