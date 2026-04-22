import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * Long-lived MCP tools must resolve `session_id` via the active-session registry when
 * `PARADIUS_SESSION_ID` is not in the frozen server env.
 *
 * The fix: `session-start` writes `{session_id, workspace_cwd, pid}` to a
 * global `active-session.json` registry, and `resolveToolSessionId()` falls
 * back to it when the explicit id and env var are both missing.
 *
 * Probe: write a valid registry row under an isolated
 * `PARADIUS_ACTIVE_SESSION_ROOT`, then call `resolveToolSessionId` with an
 * empty env. It must return the registry id, not the `"unknown"` sentinel.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "active-session-registry",
    title: "resolveToolSessionId falls back to active-session registry",
    severity: /** @type {const} */ ("P1"),
  };

  const registryRoot = await ctx.sandboxChild("active-session-root");
  const registryPath = join(registryRoot, "active-session.json");
  const recordedId = "9b7f1b2e-8f8a-4ac9-9c84-8b2b9e4a55aa";

  const evidence = { registryRoot, registryPath, recordedId };
  const prevOverride = process.env.PARADIUS_ACTIVE_SESSION_ROOT;
  try {
    const distDir = ctx.distDir;
    const sessionStateMod = await import(
      pathToFileURL(join(distDir, "lib", "session-state.mjs")).href
    );
    const registryMod = await import(
      pathToFileURL(join(distDir, "lib", "active-session-registry.mjs")).href
    );

    // Point the registry at our sandbox and write a valid row.
    process.env.PARADIUS_ACTIVE_SESSION_ROOT = registryRoot;
    try {
      await registryMod.writeActiveSession({
        session_id: recordedId,
        workspace_cwd: ctx.sandboxRoot,
        activated_at: Date.now(),
        pid: process.pid,
      });

      const raw = await readFile(registryPath, "utf8");
      evidence.registryContent = JSON.parse(raw);

      const emptyEnv = /** @type {NodeJS.ProcessEnv} */ ({
        PARADIUS_ACTIVE_SESSION_ROOT: registryRoot,
      });
      const resolved = await sessionStateMod.resolveToolSessionId(emptyEnv);
      evidence.resolvedWithEmptyEnv = resolved;

      const envId = "18b3a22c-4312-4dbe-9f7a-b06ae2c1cafe";
      const resolvedEnv = await sessionStateMod.resolveToolSessionId({
        PARADIUS_ACTIVE_SESSION_ROOT: registryRoot,
        PARADIUS_SESSION_ID: envId,
      });
      evidence.resolvedWithEnv = resolvedEnv;

      const ok = resolved === recordedId && resolvedEnv === envId;
      const summary = ok
        ? "resolveToolSessionId returned registry id when env empty and env id when present"
        : resolved !== recordedId
          ? `registry fallback returned ${JSON.stringify(resolved)} (expected ${recordedId})`
          : `env priority returned ${JSON.stringify(resolvedEnv)} (expected ${envId})`;

      return result({
        ...base,
        status: ok ? "pass" : "fail",
        summary,
        evidence,
        nextStep: ok
          ? "None."
          : "Verify `resolveToolSessionId` awaits `readActiveSessionId()` before returning UNKNOWN_SESSION_ID and that `session-start` writes the registry (see `src/lib/active-session-registry.ts`).",
      });
    } finally {
      if (prevOverride === undefined) {
        // Use Reflect to remove the key cleanly; assigning `undefined` would
        // leak the literal string "undefined" into process.env.
        Reflect.deleteProperty(process.env, "PARADIUS_ACTIVE_SESSION_ROOT");
      } else {
        process.env.PARADIUS_ACTIVE_SESSION_ROOT = prevOverride;
      }
    }
  } catch (err) {
    return result({
      ...base,
      status: "fail",
      summary: `probe threw: ${err instanceof Error ? err.message : String(err)}`,
      evidence,
      nextStep:
        "Run `pnpm build` so the probe sees `dist/lib/session-state.mjs` and `dist/lib/active-session-registry.mjs`.",
    });
  }
}
