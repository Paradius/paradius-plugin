import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * Config overlay must rebind model aliases per workspace and per role without editing
 * plugin source, with correct precedence (env > workspace > user > defaults).
 *
 * This probe exercises three thin slices against the built overlay loader
 * and `resolveRoleModelId`:
 *
 *   1. workspace config overrides a built-in alias (`SONNET → foo-model`)
 *   2. env var overrides a role-level workspace override
 *   3. unknown alias falls through to the built-in `CLI_MODEL_IDS` table,
 *      so model resolution never silently invents a slug.
 *
 * No cursor-agent spawn required — the probe imports the compiled modules.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "config-overlay-precedence",
    title: "Config overlay merges env > workspace > user > defaults",
    severity: /** @type {const} */ ("P1"),
  };

  const evidence = {};
  let ok = true;
  let summary;

  try {
    const sandbox = await ctx.sandboxChild("config-overlay-sandbox");
    const cursorSession = join(sandbox, ".cursor-session");
    await mkdir(cursorSession, { recursive: true });
    await writeFile(
      join(cursorSession, "paradius.config.json"),
      JSON.stringify({
        models: { SONNET: "workspace-sonnet-slug" },
        roles: { "code-reviewer": { model: "workspace-reviewer-slug" } },
      }),
      "utf8",
    );

    // Import from dist so we're testing the shipped build, not TS source.
    const modelsMod = await import(
      pathToFileURL(join(ctx.distDir, "config", "workspace", "models.mjs")).href
    );
    const overlayMod = await import(
      pathToFileURL(join(ctx.distDir, "config", "overlay", "loader.mjs")).href
    );

    overlayMod.clearOverlayCache();
    const previousEnv = process.env.PARADIUS_ROLE_CODE_REVIEWER_MODEL;
    const previousUserCfg = process.env.PARADIUS_USER_CONFIG;
    // Neutralize a real user config from $HOME; the probe owns precedence.
    process.env.PARADIUS_USER_CONFIG = join(sandbox, ".paradius-user-empty.json");
    try {
      // (1) Workspace config wins for a known alias.
      const sonnetSlug = modelsMod.resolveModelId("SONNET", sandbox);
      evidence.sonnetSlug = sonnetSlug;
      if (sonnetSlug !== "workspace-sonnet-slug") {
        ok = false;
        summary = `workspace override ignored: resolveModelId("SONNET") → ${sonnetSlug}`;
      }

      // (2) Env var wins over workspace role override.
      process.env.PARADIUS_ROLE_CODE_REVIEWER_MODEL = "env-reviewer-slug";
      overlayMod.clearOverlayCache();
      const reviewerSlug = modelsMod.resolveRoleModelId("code-reviewer", "COMPOSER", {
        workspaceCwd: sandbox,
      });
      evidence.reviewerSlug = reviewerSlug;
      if (ok && reviewerSlug !== "env-reviewer-slug") {
        ok = false;
        summary = `env role override ignored: resolveRoleModelId → ${reviewerSlug}`;
      }

      // (3) Unknown alias without override falls through to the defaults
      //     table (symbolic alias → literal slug). If the alias is unknown
      //     AND no overlay binds it, we treat the input as a literal slug.
      const unknownSlug = modelsMod.resolveModelId("never-heard-of-this-alias", sandbox);
      evidence.unknownSlug = unknownSlug;
      if (ok && unknownSlug !== "never-heard-of-this-alias") {
        ok = false;
        summary = `unknown alias not passed through as literal: got ${unknownSlug}`;
      }

      if (ok) {
        summary = "overlay precedence correct (workspace > defaults, env > workspace role)";
      }
    } finally {
      if (previousEnv === undefined)
        Reflect.deleteProperty(process.env, "PARADIUS_ROLE_CODE_REVIEWER_MODEL");
      else process.env.PARADIUS_ROLE_CODE_REVIEWER_MODEL = previousEnv;
      if (previousUserCfg === undefined)
        Reflect.deleteProperty(process.env, "PARADIUS_USER_CONFIG");
      else process.env.PARADIUS_USER_CONFIG = previousUserCfg;
      overlayMod.clearOverlayCache();
    }
  } catch (err) {
    ok = false;
    summary = `probe threw: ${err instanceof Error ? err.message : String(err)}`;
    evidence.throwMessage = summary;
  }

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: summary ?? "",
    evidence,
    nextStep: ok
      ? "None."
      : "Check `src/config/overlay/loader.ts` precedence (env > workspace > user) and `resolveRoleModelId` wiring. Rebuild and re-run.",
  });
}
