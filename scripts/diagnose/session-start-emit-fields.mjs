import { assertHookBuilt, result, spawnHook } from "./lib.mjs";

/**
 * The session-start hook emits `additional_context`; delivery to the agent may differ.
 * For diagnostics it should emit all three field candidates:
 *   - additional_context (snake_case, current spec)
 *   - additionalContext (camelCase, alternative)
 *   - hookSpecificOutput.additionalContext (Claude Code / hooks v2)
 *
 * This probe only validates the "emit" side. Actual delivery (does Cursor see
 * it?) is answered by the agent via the slash command in a fresh chat.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "session-start-emit-fields",
    title: "session-start emits additional_context (and diagnostic alternatives)",
    severity: /** @type {const} */ ("P1"),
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

  const cwd = await ctx.sandboxChild("session-start-emit-fields");
  const { stdout, stderr, json } = await spawnHook({
    hook: "session-start",
    stdin: {},
    cwd,
    env: {
      PARADIUS_CWD: cwd,
      PARADIUS_SESSION_ID: "sess-session-start-emit-fields",
      PARADIUS_DEBUG_EMIT: "1",
    },
  });

  if (!json || typeof json !== "object") {
    return result({
      ...base,
      status: "fail",
      summary: "session-start did not emit parseable JSON",
      evidence: {
        stdoutBytes: Buffer.byteLength(stdout, "utf8"),
        stdoutHead: stdout.slice(0, 200),
        stderrHead: stderr.slice(0, 200),
      },
      nextStep: "Check for a thrown error in session-start.ts that bypasses emit().",
    });
  }

  const hasSnake =
    typeof json.additional_context === "string" && json.additional_context.length > 0;
  const hasCamel = typeof json.additionalContext === "string" && json.additionalContext.length > 0;
  const hasHookSpecific =
    typeof json?.hookSpecificOutput?.additionalContext === "string" &&
    json.hookSpecificOutput.additionalContext.length > 0;

  const count = [hasSnake, hasCamel, hasHookSpecific].filter(Boolean).length;
  const containsMarker = (val) => typeof val === "string" && val.includes("[PARADIUS_ACTIVE]");
  const markerInSnake = containsMarker(json.additional_context);
  const markerInCamel = containsMarker(json.additionalContext);
  const markerInHookSpecific = containsMarker(json?.hookSpecificOutput?.additionalContext);

  let status = "fail";
  let summary = "";
  if (count >= 2 && (markerInSnake || markerInCamel || markerInHookSpecific)) {
    status = "pass";
    summary = `diagnostic triple-emit active (fields: snake=${hasSnake}, camel=${hasCamel}, hookSpecific=${hasHookSpecific})`;
  } else if (count === 1 && hasSnake && markerInSnake) {
    status = "unknown";
    summary = "only `additional_context` emitted (legacy); diagnostic patch not applied";
  } else if (count === 0) {
    status = "fail";
    summary = "no additional-context field emitted at all";
  } else {
    status = "unknown";
    summary = `partial emit (fields=${count}); cannot determine whether patch is active`;
  }

  return result({
    ...base,
    status,
    summary,
    evidence: {
      emitBytes: Buffer.byteLength(stdout, "utf8"),
      hasSnake,
      hasCamel,
      hasHookSpecific,
      markerInSnake,
      markerInCamel,
      markerInHookSpecific,
      topLevelKeys: Object.keys(json),
    },
    nextStep:
      status === "pass"
        ? "None. Triple-emit is the final design: Cursor picks whichever field it recognizes, the others are discarded. Keep as defense-in-depth against schema drift."
        : "Restore triple-emit: session-start must emit additional_context + additionalContext + hookSpecificOutput.additionalContext simultaneously.",
  });
}
