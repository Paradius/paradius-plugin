import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const AGENTS_DIR = join(pluginRoot, "agents");

/**
 * Roles whose deliverable is the RESPONSE TEXT itself (analysis, findings,
 * verdicts, designs). Must use the shared `_includes/chain-read.md` snippet
 * to prevent regression to the "3-line summary" compression bug that starves
 * the orchestrator of context. See chain-read.md for the rationale.
 */
const READ_REPORT_ROLES = Object.freeze([
  "explore",
  "code-reviewer",
  "docs-researcher",
  "analogy-builder",
  "structured-explainer",
  "verifier",
  "adversarial-attacker",
  "enforcer",
  "perspective-architect",
  "plugin-architect",
]);

/**
 * Roles whose deliverable is FILES they modify. Must use the shared
 * `_includes/chain-modify.md` snippet so their response summary is rich
 * enough (5–10 lines, files changed, follow-ups) for orchestration.
 */
const MODIFY_ROLES = Object.freeze(["implementer"]);

/**
 * Anti-pattern directives that previously appeared copy-pasted across
 * multiple role bodies. Any new occurrence outside `_includes/chain-read.md`
 * (where they are documented as what NOT to do) is a regression.
 */
const FORBIDDEN_IN_ROLE_BODY = Object.freeze([
  "3-line summary",
  "summary IS your deliverable",
  "summary IS the deliverable",
  "DO NOT return the full content",
  "DO NOT return full file contents",
]);

describe("agent body chain-protocol invariant", () => {
  for (const role of READ_REPORT_ROLES) {
    it(`${role} uses the shared chain-read include`, async () => {
      const body = await readFile(join(AGENTS_DIR, `${role}.md`), "utf8");
      assert.ok(
        body.includes("{{include: _includes/chain-read.md}}"),
        `${role}.md must reference {{include: _includes/chain-read.md}} so its report is emitted inline`,
      );
    });
  }

  for (const role of MODIFY_ROLES) {
    it(`${role} uses the shared chain-modify include`, async () => {
      const body = await readFile(join(AGENTS_DIR, `${role}.md`), "utf8");
      assert.ok(
        body.includes("{{include: _includes/chain-modify.md}}"),
        `${role}.md must reference {{include: _includes/chain-modify.md}}`,
      );
    });
  }

  it("no role body re-declares the forbidden compression directives", async () => {
    const offenders = [];
    for (const role of [...READ_REPORT_ROLES, ...MODIFY_ROLES]) {
      const body = await readFile(join(AGENTS_DIR, `${role}.md`), "utf8");
      for (const bad of FORBIDDEN_IN_ROLE_BODY) {
        if (body.includes(bad)) offenders.push(`${role}: "${bad}"`);
      }
    }
    assert.deepEqual(
      offenders,
      [],
      `Role bodies must not duplicate the compression anti-pattern; use the shared include instead. Offenders:\n${offenders.join("\n")}`,
    );
  });

  it("the chain-read include itself exists and states the inline-report contract", async () => {
    const snippet = await readFile(join(AGENTS_DIR, "_includes", "chain-read.md"), "utf8");
    assert.ok(
      snippet.includes("<chain-protocol>"),
      "chain-read.md must open with <chain-protocol>",
    );
    assert.ok(
      /inline/i.test(snippet),
      "chain-read.md must mandate inline report emission (not compression)",
    );
  });

  it("the chain-modify include itself exists and states the file-deliverable contract", async () => {
    const snippet = await readFile(join(AGENTS_DIR, "_includes", "chain-modify.md"), "utf8");
    assert.ok(
      snippet.includes("<chain-protocol>"),
      "chain-modify.md must open with <chain-protocol>",
    );
    assert.ok(
      /Files changed/.test(snippet),
      "chain-modify.md must require a Files changed section",
    );
  });
});
