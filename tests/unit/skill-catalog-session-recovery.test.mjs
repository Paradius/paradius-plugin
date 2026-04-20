import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pluginRoot = join(__dirname, "..", "..");

describe("skill catalog — session recovery strings", () => {
  it("review-gates mentions paradius_session_complete", async () => {
    const body = await readFile(join(pluginRoot, "skills", "review-gates", "SKILL.md"), "utf8");
    assert.ok(body.includes("paradius_session_complete"));
  });

  it("using-plugin has Session recovery heading and paradius_recover_session", async () => {
    const body = await readFile(join(pluginRoot, "skills", "using-plugin", "SKILL.md"), "utf8");
    assert.ok(body.includes("## Session recovery"));
    assert.ok(body.includes("paradius_recover_session"));
  });

  it("executing-plans mentions subtaskId for dispatch", async () => {
    const body = await readFile(join(pluginRoot, "skills", "executing-plans", "SKILL.md"), "utf8");
    assert.ok(body.includes("subtaskId"));
    assert.ok(body.includes("active_plan.subtasks"));
  });

  it("planner agent mentions plan.md and subtasks", async () => {
    const body = await readFile(join(pluginRoot, "agents", "planner.md"), "utf8");
    assert.ok(body.includes("plan.md"));
    assert.ok(body.includes('"subtasks"'));
  });

  it("00-how-to-think mentions paradius_session_complete", async () => {
    const body = await readFile(join(pluginRoot, "rules", "main", "00-how-to-think.mdc"), "utf8");
    assert.ok(body.includes("paradius_session_complete"));
  });
});
