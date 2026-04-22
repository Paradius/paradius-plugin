import { assertHookBuilt, result, spawnHook } from "./lib.mjs";

/**
 * `before-mcp-dispatch` must accept Cursor's envelope where `tool_input` is a **JSON string**,
 * not only wrapped objects or flat shapes.
 *
 * This probe replays a payload modeled after the log captured on
 * 2026-04-21T02:58:59 during the regression investigation. It must NOT deny
 * with `requires { role, task }`. Any other decision is acceptable (the probe
 * is about stdin parsing, not about budget / intent gating).
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "dispatch-wrapped-tool-input",
    title: "Dispatch hook reads tool_input when Cursor serializes it as JSON string",
    severity: /** @type {const} */ ("P0"),
  };

  try {
    await assertHookBuilt("before-mcp-dispatch", ctx.distDir);
  } catch (err) {
    return result({
      ...base,
      status: "skipped",
      summary: err instanceof Error ? err.message : String(err),
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const marker = "Paradius: paradius_dispatch requires { role, task }.";

  const cwd = await ctx.sandboxChild("dispatch-wrapped-tool-input");
  const liveShape = {
    tool_name: "paradius_dispatch",
    tool_input: JSON.stringify({
      role: "explore",
      task: "Explore workspace layout: top-level dirs, packages, stack summary.",
    }),
    session_id: "sess-dispatch-wrapped-tool-input",
    conversation_id: "conv-dispatch-wrapped-tool-input",
    generation_id: "gen-dispatch-wrapped-tool-input",
    model: "claude-sonnet-4",
    command: "run_mcp",
    hook_event_name: "before-mcp-dispatch",
    cursor_version: "0.99.0",
    workspace_roots: [cwd],
    user_email: "probe@paradius.dev",
    transcript_path: "/tmp/transcript.jsonl",
  };

  const out = await spawnHook({
    hook: "before-mcp-dispatch",
    stdin: liveShape,
    cwd,
    env: {
      PARADIUS_CWD: cwd,
      PARADIUS_SESSION_ID: "sess-dispatch-wrapped-tool-input",
      PARADIUS_DEBUG: "1",
    },
  });

  const msg = typeof out.json?.user_message === "string" ? out.json.user_message : "";
  const deniedForMissingArgs = msg.startsWith(marker);
  const permission = out.json?.permission ?? null;

  const ok = !deniedForMissingArgs;
  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? `live-shape payload parsed; permission=${permission}`
      : "live-shape payload triggered `requires { role, task }` deny — extractDispatchArgs regressed",
    evidence: {
      permission,
      user_message: msg.slice(0, 200),
      stdoutPreview: out.stdout.slice(0, 200),
    },
    nextStep: ok
      ? "None."
      : "Inspect src/lib/dispatch-args.ts — the `wrapped-string` branch must JSON.parse tool_input when it is a string, then read role/task from the parsed object.",
  });
}
