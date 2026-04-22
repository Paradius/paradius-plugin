import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PLUGIN_ROOT, assertHookBuilt, result, spawnHook } from "./lib.mjs";

/**
 * `session-start` must inject `skills/using-plugin/SKILL.md` wrapped in
 * `<EXTREMELY_IMPORTANT>…</EXTREMELY_IMPORTANT>` inside emitted `additional_context`.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "director-inject",
    title: "Director injection: using-plugin skill in additional_context",
    severity: /** @type {const} */ ("P0"),
  };

  try {
    await assertHookBuilt("session-start", ctx.distDir);
  } catch (err) {
    return result({
      ...base,
      status: "skipped",
      summary: err instanceof Error ? err.message : String(err),
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const cwd = await ctx.sandboxChild("director-inject");
  const { stdout, stderr, json } = await spawnHook({
    hook: "session-start",
    stdin: {},
    cwd,
    env: { PARADIUS_CWD: cwd, PARADIUS_SESSION_ID: "sess-director-inject" },
  });

  if (!json || typeof json !== "object") {
    return result({
      ...base,
      status: "fail",
      summary: "session-start did not emit parseable JSON",
      evidence: { stdoutHead: stdout.slice(0, 200), stderrHead: stderr.slice(0, 200) },
      nextStep: "Inspect dist/hooks/session-start.mjs; ensure emit() is reached.",
    });
  }

  const additional =
    typeof json.additional_context === "string"
      ? json.additional_context
      : typeof json.additionalContext === "string"
        ? json.additionalContext
        : typeof json?.hookSpecificOutput?.additionalContext === "string"
          ? json.hookSpecificOutput.additionalContext
          : "";

  const hasImportantOpen = additional.includes("<EXTREMELY_IMPORTANT>");
  const hasImportantClose = additional.includes("</EXTREMELY_IMPORTANT>");
  const mentionsUsingPlugin = /using-plugin/i.test(additional);

  // Skill body fingerprint — the `using-plugin` skill has no `# ` heading (it
  // starts with frontmatter + `<SUBAGENT-STOP>` + `<MAIN-IS-DIRECTOR>`), so
  // relying on a markdown heading gave false negatives. Instead, strip the
  // frontmatter block and take the first non-empty line of the real body: that
  // line is distinctive enough to prove the full skill was embedded.
  let skillSample = "";
  try {
    const skill = await readFile(join(PLUGIN_ROOT, "skills", "using-plugin", "SKILL.md"), "utf8");
    const stripped = skill.replace(/^---\n[\s\S]*?\n---\n/, "");
    const firstLine = stripped
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.length > 0);
    skillSample = firstLine ?? "";
  } catch {
    /* non-fatal */
  }
  const includesSkillBody = skillSample.length > 0 && additional.includes(skillSample);

  const ok = hasImportantOpen && hasImportantClose && mentionsUsingPlugin && includesSkillBody;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? "using-plugin skill is wrapped in <EXTREMELY_IMPORTANT> and injected"
      : "additional_context lacks the <EXTREMELY_IMPORTANT> wrapper or the skill body",
    evidence: {
      hasImportantOpen,
      hasImportantClose,
      mentionsUsingPlugin,
      includesSkillBody,
      skillFirstHeading: skillSample,
      additionalContextBytes: Buffer.byteLength(additional, "utf8"),
      additionalContextHead: additional.slice(0, 180),
    },
    nextStep: ok
      ? "In Cursor: open a fresh chat and confirm the agent context includes the injected block (delivery is separate from hook emit)."
      : "Fix `loadDirectorInjection` in `src/hooks/session-start.ts`, then `pnpm build`.",
  });
}
