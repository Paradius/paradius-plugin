import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ROLE_NAMES, resolveRole } from "../../dist/config/roles/index.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolve(__dirname, "..", "..");
const SKILLS_DIR = join(PLUGIN_ROOT, "assets", "skills");
const AGENTS_DIR = join(PLUGIN_ROOT, "assets", "agents");

async function readSkill(name) {
  return readFile(join(SKILLS_DIR, name, "SKILL.md"), "utf8");
}

async function readAgent(name) {
  return readFile(join(AGENTS_DIR, `${name}.md`), "utf8");
}

/**
 * Integration of the Paradius execution loop.
 *
 * Pipeline:
 *   brainstorming (Gate 1 + Gate 2)
 *     → orchestrator (routes)
 *       → writing-plans (plan doc with RED/GREEN)
 *         → test-driven-development (binding discipline)
 *           → executing-plans (per-subtask dispatch + evidence)
 *             → review-gates (Gate A spec + Gate B quality)
 *               → verification-before-completion
 *
 * Roles in the loop:
 *   planner (coordinator) produces the plan.
 *   implementer (executor) runs each subtask.
 *   verifier / objective-reviewer (executor) runs Gate A.
 *   code-reviewer (executor) runs Gate B.
 *
 * These tests verify that the chain is internally consistent and that the
 * hard-gates reject every known bypass.
 */
describe("execution loop — chain integrity", () => {
  it("brainstorming routes downstream to orchestrator", async () => {
    const body = await readSkill("brainstorming");
    assert.match(body, /orchestrator/, "brainstorming must hand off to orchestrator");
  });

  it("orchestrator routes to writing-plans and executing-plans", async () => {
    const body = await readSkill("orchestrator");
    assert.match(body, /writing-plans/, "orchestrator must reference writing-plans");
    assert.match(body, /executing-plans/, "orchestrator must reference executing-plans");
    assert.match(body, /review-gates/, "orchestrator must reference review-gates");
  });

  it("writing-plans enforces RED/GREEN pairing via test-driven-development", async () => {
    const body = await readSkill("writing-plans");
    assert.match(body, /test-driven-development/, "writing-plans must reference TDD");
    assert.match(body, /RED/, "writing-plans must mention RED step");
    assert.match(body, /GREEN/, "writing-plans must mention GREEN step");
  });

  it("test-driven-development has HARD-GATE and FORBIDDEN-VOCABULARY", async () => {
    const body = await readSkill("test-driven-development");
    assert.match(body, /<HARD-GATE>/, "TDD must have HARD-GATE block");
    assert.match(body, /<FORBIDDEN-VOCABULARY>/, "TDD must have FORBIDDEN-VOCABULARY block");
  });

  it("executing-plans rejects plans without RED step", async () => {
    const body = await readSkill("executing-plans");
    assert.match(body, /<HARD-GATE>/, "executing-plans must have HARD-GATE block");
    assert.match(
      body,
      /every implementation subtask has a preceding RED/i,
      "executing-plans HARD-GATE must require RED-step for every implementation subtask",
    );
    assert.match(
      body,
      /Dispatching executors against a plan that fails either check is a compliance failure/i,
      "executing-plans must declare bypass as compliance failure",
    );
  });

  it("executing-plans defines per-subtask evidence requirement", async () => {
    const body = await readSkill("executing-plans");
    assert.match(body, /ONE SUBTASK → ONE DISPATCH → ONE EVIDENCE CAPTURE/, "Iron Law present");
  });

  it("review-gates defines both Gate A and Gate B as independent dispatches", async () => {
    const body = await readSkill("review-gates");
    assert.match(body, /Gate A[^.]*(Spec compliance|spec-compliance)/i);
    assert.match(body, /Gate B[^.]*(Code quality|code-quality)/i);
    assert.match(
      body,
      /Both gates MUST be executed as independent subagent dispatches/i,
      "review-gates must declare both gates independent",
    );
  });

  it("review-gates Gate B mandates checking testing-anti-patterns.md", async () => {
    const body = await readSkill("review-gates");
    assert.match(body, /testing-anti-patterns\.md/, "Gate B must reference anti-patterns doc");
  });

  it("review-gates runs before verification-before-completion", async () => {
    const body = await readSkill("review-gates");
    assert.match(
      body,
      /verification-before-completion/,
      "review-gates must hand off to verification-before-completion",
    );
  });

  it("verification-before-completion lists review-gates as a precondition", async () => {
    const body = await readSkill("verification-before-completion");
    assert.match(
      body,
      /review-gates/,
      "verification-before-completion must reference review-gates",
    );
  });
});

describe("execution loop — role contracts", () => {
  it("all loop roles are declared in data.ts", () => {
    const required = ["planner", "implementer", "verifier", "objective-reviewer", "code-reviewer"];
    const missing = required.filter((r) => !ROLE_NAMES.includes(r));
    assert.deepEqual(missing, [], `missing loop roles: ${missing.join(", ")}`);
  });

  it("planner is a coordinator tier (Sonnet)", () => {
    const role = resolveRole("planner");
    assert.equal(role.tier, "coordinator", "planner must be coordinator tier");
  });

  it("implementer is an executor tier (Composer/Sonnet)", () => {
    const role = resolveRole("implementer");
    assert.equal(role.tier, "executor", "implementer must be executor tier");
  });

  it("planner.md agent body enforces RED/GREEN + writing-plans", async () => {
    const body = await readAgent("planner");
    assert.match(body, /writing-plans/, "planner must reference writing-plans");
    assert.match(body, /test-driven-development/, "planner must reference TDD");
    assert.match(body, /RED/, "planner must mention RED");
    assert.match(body, /GREEN/, "planner must mention GREEN");
  });

  it("implementer.md agent body describes disciplined plan execution", async () => {
    const body = await readAgent("implementer");
    assert.match(body, /plan/i, "implementer must reference the plan");
    assert.match(
      body,
      /(disciplined|EXACTLY|do NOT deviate)/i,
      "implementer must commit to plan discipline",
    );
  });

  it("code-reviewer is an executor tier (Composer)", () => {
    const role = resolveRole("code-reviewer");
    assert.equal(role.tier, "executor", "code-reviewer must be executor tier");
  });

  it("verifier is an executor tier (Composer)", () => {
    const role = resolveRole("verifier");
    assert.equal(role.tier, "executor", "verifier must be executor tier");
  });
});

describe("execution loop — gate failure scenarios", () => {
  it("executing-plans forbids batch-dispatch phrasing", async () => {
    const body = await readSkill("executing-plans");
    assert.match(
      body,
      /batch-dispatch/,
      "executing-plans FORBIDDEN-VOCABULARY must include batch-dispatch",
    );
  });

  it("executing-plans fails when RED test fails for the wrong reason", async () => {
    const body = await readSkill("executing-plans");
    assert.match(
      body,
      /RED test fails for a reason other than the missing implementation/i,
      "executing-plans must document the wrong-reason RED branch",
    );
    assert.match(body, /Do NOT proceed to GREEN/, "wrong-reason RED must block GREEN");
  });

  it("executing-plans fails when GREEN breaks another test", async () => {
    const body = await readSkill("executing-plans");
    assert.match(
      body,
      /GREEN passes the new test but breaks another test/i,
      "executing-plans must document the regression branch",
    );
    assert.match(body, /STOP.*Do NOT move to next subtask/i, "regression must stop execution");
  });

  it("executing-plans fails when executor writes files outside Deliverables", async () => {
    const body = await readSkill("executing-plans");
    assert.match(
      body,
      /files outside the plan's Deliverables/i,
      "executing-plans must document the scope-creep branch",
    );
    assert.match(body, /Revert the out-of-scope changes/i, "scope creep must be reverted");
  });

  it("review-gates rejects 'looks good' and similar phrases", async () => {
    const body = await readSkill("review-gates");
    assert.match(body, /looks good/i);
    assert.match(body, /lgtm/i);
    assert.match(body, /ship it/i);
  });

  it("review-gates requires resolution branch on FAIL (AskQuestion)", async () => {
    const body = await readSkill("review-gates");
    assert.match(body, /Resolution branch on FAIL/i);
    assert.match(body, /AskQuestion/, "resolution must use AskQuestion, not prose");
    assert.match(body, /Resolve now/i);
    assert.match(body, /Revise plan/i);
  });

  it("TDD FORBIDDEN-VOCABULARY covers common bypass excuses", async () => {
    const body = await readSkill("test-driven-development");
    const excuses = ["trivial", "quick", "easy", "just", "only"];
    const missing = excuses.filter((e) => !new RegExp(`\\b${e}\\b`, "i").test(body));
    assert.deepEqual(missing, [], `TDD must forbid these excuse words: ${missing.join(", ")}`);
  });
});
