import { stat } from "node:fs/promises";
import { join } from "node:path";
import { result } from "./lib.mjs";

/**
 * After migrating to `.cursor-plugin/plugin.json`, the install dir must not
 * keep top-level `plugin.json` or `hooks.json` when the v2 layout is present.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "install-leftovers",
    title: "No legacy plugin.json/hooks.json at install-dir root when v2 layout is present",
    severity: /** @type {const} */ ("P2"),
  };

  const installDir = ctx.installDir;

  async function exists(rel) {
    try {
      await stat(join(installDir, rel));
      return true;
    } catch {
      return false;
    }
  }

  const markerPlugin = await exists(".cursor-plugin/plugin.json");
  const markerHooks = await exists(".cursor-plugin/hooks.json");
  const legacyPlugin = await exists("plugin.json");
  const legacyHooks = await exists("hooks.json");

  const leftoverPlugin = markerPlugin && legacyPlugin;
  const leftoverHooks = markerHooks && legacyHooks;
  const anyLeftover = leftoverPlugin || leftoverHooks;

  if (!markerPlugin && !markerHooks) {
    return result({
      ...base,
      status: "unknown",
      summary: "install dir has no v2 markers (.cursor-plugin/*); cannot determine leftover state",
      evidence: { installDir, markerPlugin, markerHooks, legacyPlugin, legacyHooks },
      nextStep: "Run `pnpm paradius-install` first, then retry.",
    });
  }

  return result({
    ...base,
    status: anyLeftover ? "fail" : "pass",
    summary: anyLeftover
      ? `legacy files coexist with v2 markers: plugin=${leftoverPlugin} hooks=${leftoverHooks}`
      : "no legacy leftovers alongside v2 markers",
    evidence: { installDir, markerPlugin, markerHooks, legacyPlugin, legacyHooks },
    nextStep: anyLeftover
      ? "Call `removeLegacyLayoutLeftovers()` from `paradius-install.mjs` after v2 install."
      : "None.",
  });
}
