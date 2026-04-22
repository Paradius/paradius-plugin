import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * `paradius_bypass` must honor an explicit `session_id` in tool input for the marker filename,
 * not silently strip it via schema defaults.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "bypass-session-id",
    title: "paradius_bypass accepts explicit session_id",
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

  const bypassRoot = await ctx.sandboxChild("bypass-session-bypass-root");
  const cwd = await ctx.sandboxChild("bypass-session-cwd");
  const envSid = "sess-env-fallback";
  const explicitSid = "sess-explicit-id";

  const prevRoot = process.env.PARADIUS_BYPASS_ROOT;
  const prevSid = process.env.PARADIUS_SESSION_ID;
  process.env.PARADIUS_BYPASS_ROOT = bypassRoot;
  process.env.PARADIUS_SESSION_ID = envSid;

  /** @type {any} */
  let response;
  let invokeError = null;
  try {
    const mod = await import(pathToFileURL(toolBin).href);
    const confirmMod = await import(pathToFileURL(confirmBin).href);
    response = await mod.handleParadiusBypass(
      { action: "on", ttl_minutes: 5, session_id: explicitSid },
      cwd,
    );
    if (response && typeof response === "object" && response.status === "pending_consent") {
      response = await confirmMod.handleParadiusBypassConfirm(
        { nonce: response.nonce, granted: true, session_id: explicitSid },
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
      nextStep: "Investigate paradius-bypass.ts — handler should never throw.",
    });
  }

  const filesGlobal = await listing(bypassRoot);
  const filesWorkspace = await listing(join(cwd, ".cursor-session", "bypass"));

  const honoredGlobal = filesGlobal.includes(`${explicitSid}.json`);
  const honoredWorkspace = filesWorkspace.includes(`${explicitSid}.json`);
  const fallbackGlobal = filesGlobal.includes(`${envSid}.json`);
  const fallbackWorkspace = filesWorkspace.includes(`${envSid}.json`);

  const sessionIdInResponse =
    response && typeof response === "object" ? response.session_id : undefined;

  const ok =
    (honoredGlobal || honoredWorkspace) &&
    !fallbackGlobal &&
    !fallbackWorkspace &&
    sessionIdInResponse === explicitSid;

  let summary;
  if (ok) summary = "session_id is accepted and used in the marker filename + response";
  else if (fallbackGlobal || fallbackWorkspace)
    summary = "session_id was ignored (Zod strip); handler fell back to env";
  else if (sessionIdInResponse !== explicitSid)
    summary = `response.session_id is "${String(sessionIdInResponse)}", expected "${explicitSid}"`;
  else summary = "marker not found; handler may have failed silently";

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary,
    evidence: {
      response,
      filesGlobal,
      filesWorkspace,
      honored: { global: honoredGlobal, workspace: honoredWorkspace },
      fallback: { global: fallbackGlobal, workspace: fallbackWorkspace },
    },
    nextStep: ok
      ? "None."
      : "Extend the tool input schema with optional `session_id` and prefer it over env fallback.",
  });
}

async function listing(dir) {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}
