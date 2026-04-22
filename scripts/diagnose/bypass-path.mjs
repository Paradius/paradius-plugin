import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * `paradius_bypass` must write its marker under shared storage hooks can read:
 * `PARADIUS_BYPASS_ROOT` (override) > `$HOME/.paradius/bypass` > cwd fallback.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "bypass-path",
    title: "Bypass marker lands in a shared storage reachable from hooks",
    severity: /** @type {const} */ ("P1"),
  };

  const toolBin = join(ctx.distDir, "mcp-server", "tools", "paradius-bypass.mjs");
  const confirmBin = join(ctx.distDir, "mcp-server", "tools", "paradius-bypass-confirm.mjs");
  try {
    await stat(toolBin);
    await stat(confirmBin);
  } catch {
    return result({
      ...base,
      status: "skipped",
      summary: "dist/mcp-server/tools/paradius-bypass*.mjs not found",
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const bypassRoot = await ctx.sandboxChild("bypass-path-root");
  const cwd = await ctx.sandboxChild("bypass-path-cwd");
  const sid = "sess-bypass-path";

  const prevRoot = process.env.PARADIUS_BYPASS_ROOT;
  const prevSid = process.env.PARADIUS_SESSION_ID;
  process.env.PARADIUS_BYPASS_ROOT = bypassRoot;
  process.env.PARADIUS_SESSION_ID = sid;

  /** @type {unknown} */
  let response;
  let invokeError = null;
  try {
    const mod = await import(pathToFileURL(toolBin).href);
    const confirmMod = await import(pathToFileURL(confirmBin).href);
    response = await mod.handleParadiusBypass({ action: "on", ttl_minutes: 5 }, cwd);
    if (response && typeof response === "object" && response.status === "pending_consent") {
      response = await confirmMod.handleParadiusBypassConfirm(
        { nonce: response.nonce, granted: true },
        cwd,
      );
    }
  } catch (err) {
    invokeError = err instanceof Error ? err.message : String(err);
  } finally {
    if (prevRoot === undefined) Reflect.deleteProperty(process.env, "PARADIUS_BYPASS_ROOT");
    else process.env.PARADIUS_BYPASS_ROOT = prevRoot;
    if (prevSid === undefined) Reflect.deleteProperty(process.env, "PARADIUS_SESSION_ID");
    else process.env.PARADIUS_SESSION_ID = prevSid;
  }

  if (invokeError) {
    return result({
      ...base,
      status: "fail",
      summary: `handleParadiusBypass threw: ${invokeError}`,
      evidence: { invokeError },
      nextStep:
        "Investigate paradius-bypass.ts — should not throw. Check bypass-state.ts exports and imports.",
    });
  }

  const globalListing = await listing(bypassRoot);
  const workspaceListing = await listing(join(cwd, ".cursor-session", "bypass"));

  const landedInGlobal = globalListing.some((f) => f === `${sid}.json`);
  const landedInWorkspace = workspaceListing.some((f) => f === `${sid}.json`);

  const ok = landedInGlobal && !landedInWorkspace;

  let summary;
  if (ok) summary = "bypass marker lands in PARADIUS_BYPASS_ROOT (patch applied)";
  else if (landedInWorkspace && !landedInGlobal)
    summary = "bypass marker still lands in cwd/.cursor-session/bypass (patch missing)";
  else if (landedInGlobal && landedInWorkspace)
    summary = "marker duplicated across global and workspace storage";
  else summary = "bypass marker not found anywhere — handleParadiusBypass may have failed silently";

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary,
    evidence: {
      response,
      globalListing,
      workspaceListing,
    },
    nextStep: ok
      ? "None."
      : "Implement `bypassDir()` in `src/lib/bypass-state.ts` with that precedence; rebuild.",
  });
}

async function listing(dir) {
  try {
    return await readdir(dir);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === "ENOENT") return [];
    return [];
  }
}
