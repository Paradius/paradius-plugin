import { assertHookBuilt, result, spawnHook } from "./lib.mjs";

/**
 * `before-mcp-dispatch` must accept wrapped stdin `{ tool_input: { role, task } }`,
 * wrapped-string JSON, and flat `{ role, task }` without treating args as missing.
 *
 * A pass means the hook did not deny with the exact `requires { role, task }` prefix;
 * it may still deny for budget or intent gates.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "dispatch-args-shape",
    title: "Dispatch hook accepts both wrapped and flat stdin shapes",
    severity: /** @type {const} */ ("P1"),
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

  async function run(stdin, label) {
    const cwd = await ctx.sandboxChild(`dispatch-args-${label}`);
    const out = await spawnHook({
      hook: "before-mcp-dispatch",
      stdin,
      cwd,
      env: {
        PARADIUS_CWD: cwd,
        PARADIUS_SESSION_ID: `sess-dispatch-args-${label}`,
      },
    });
    const msg = typeof out.json?.user_message === "string" ? out.json.user_message : "";
    return {
      label,
      permission: out.json?.permission ?? null,
      user_message: msg,
      deniedForMissingArgs: msg.startsWith(marker),
    };
  }

  const wrapped = await run(
    { tool_name: "mcp_paradius_dispatch", tool_input: { role: "explore", task: "ping" } },
    "wrapped",
  );
  const wrappedString = await run(
    {
      tool_name: "mcp_paradius_dispatch",
      tool_input: JSON.stringify({ role: "explore", task: "ping" }),
    },
    "wrapped-string",
  );
  const flat = await run({ role: "explore", task: "ping" }, "flat");

  const wrappedOk = !wrapped.deniedForMissingArgs;
  const wrappedStringOk = !wrappedString.deniedForMissingArgs;
  const flatOk = !flat.deniedForMissingArgs;
  const ok = wrappedOk && wrappedStringOk && flatOk;

  const failing = [
    wrappedOk ? null : "wrapped-obj",
    wrappedStringOk ? null : "wrapped-string",
    flatOk ? null : "flat",
  ].filter(Boolean);
  const summary = ok
    ? "all three stdin shapes (wrapped-obj, wrapped-string, flat) are read successfully"
    : `rejected shape(s): ${failing.join(", ")} — dispatch gate is broken`;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary,
    evidence: { wrapped, wrappedString, flat },
    nextStep: ok
      ? "None."
      : "Ensure `extractDispatchArgs()` handles wrapped object, wrapped JSON string, and flat shapes; rebuild.",
  });
}
