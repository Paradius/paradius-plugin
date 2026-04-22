import { assertHookBuilt, lastLogEntry, readParadiusLog, result, spawnHook } from "./lib.mjs";

/**
 * `before-mcp-dispatch` must log `stdin_shape` and `stdin_keys` (with debug opt-in)
 * so stdin shapes from Cursor are observable in NDJSON logs.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "dispatch-deny-logging",
    title: "Dispatch hook logs `stdin_shape` and `stdin_keys`",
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

  const cwd = await ctx.sandboxChild("dispatch-deny-logging");
  // PARADIUS_DEBUG=1 opts into forensic log fields (stdin_keys is otherwise
  // omitted when stdin_shape is recognized, to keep the steady-state log lean).
  // The probe is the canonical consumer of these fields, so it turns the flag on.
  await spawnHook({
    hook: "before-mcp-dispatch",
    stdin: { role: "explore", task: "ping-log-shape" },
    cwd,
    env: {
      PARADIUS_CWD: cwd,
      PARADIUS_SESSION_ID: "sess-dispatch-deny-logging",
      PARADIUS_DEBUG: "1",
    },
  });

  const entries = await readParadiusLog(cwd);
  // before-mcp-dispatch emits 1..N log entries per invocation: the first carries
  // the stdin observability fields, the rest carry decision metadata. The probe
  // targets the first entry by checking for `stdin_shape` presence, not the
  // last entry, so downstream log additions don't break the assertion.
  const entry =
    entries.find((e) => e.hook === "before-mcp-dispatch" && typeof e.stdin_shape === "string") ??
    lastLogEntry(entries, (e) => e.hook === "before-mcp-dispatch");

  if (!entry) {
    return result({
      ...base,
      status: "fail",
      summary: "no before-mcp-dispatch log entry produced",
      evidence: { logEntries: entries.length },
      nextStep:
        "Ensure `before-mcp-dispatch` calls `appendLog` early; without any log entry the hook failed before logging.",
    });
  }

  const hasShape = typeof entry.stdin_shape === "string";
  const hasKeys = Array.isArray(entry.stdin_keys);
  const ok = hasShape && hasKeys;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? `log includes stdin_shape="${entry.stdin_shape}" with ${entry.stdin_keys.length} keys`
      : "log entry lacks stdin_shape / stdin_keys fields",
    evidence: {
      lastEntryKeys: Object.keys(entry),
      stdin_shape: entry.stdin_shape ?? null,
      stdin_keys: entry.stdin_keys ?? null,
    },
    nextStep: ok
      ? "None."
      : "At the start of `before-mcp-dispatch`, log `stdin_shape` and `stdin_keys`; rebuild.",
  });
}
