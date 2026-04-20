import { extractEnvVars } from "./extract-env-vars.mjs";
import { extractHooks } from "./extract-hooks.mjs";
import { extractKnowledgePacks } from "./extract-knowledge-packs.mjs";
import { extractModels } from "./extract-models.mjs";
import { extractRoles } from "./extract-roles.mjs";
import { extractScripts } from "./extract-scripts.mjs";
import { renderEnvVars } from "./render-env-vars.mjs";
import { renderHooks } from "./render-hooks.mjs";
import { renderKnowledgePacks } from "./render-knowledge-packs.mjs";
import { renderModels } from "./render-models.mjs";
import { renderRolesCatalog, renderRolesTierSummary } from "./render-roles.mjs";
import { renderScripts } from "./render-scripts.mjs";
// @ts-check
import { replaceSection } from "./section-markers.mjs";

/**
 * @typedef {Object} SectionMap
 * @property {string} [roles-summary]
 * @property {string} [roles-catalog]
 * @property {string} [hooks]
 * @property {string} [models]
 * @property {string} [knowledge-packs]
 * @property {string} [env-vars]
 * @property {string} [scripts]
 */

/**
 * @returns {Promise<SectionMap>}
 */
export async function buildSections() {
  const [roles, hooks, models, packs, envVars, scripts] = await Promise.all([
    extractRoles(),
    extractHooks(),
    extractModels(),
    extractKnowledgePacks(),
    extractEnvVars(),
    extractScripts(),
  ]);
  return {
    "roles-summary": renderRolesTierSummary(roles),
    "roles-catalog": renderRolesCatalog(roles),
    hooks: renderHooks(hooks),
    models: renderModels(models),
    "knowledge-packs": renderKnowledgePacks(packs),
    "env-vars": renderEnvVars(envVars),
    scripts: renderScripts(scripts),
  };
}

/**
 * Regenerate all marked sections in the given document.
 * @param {string} doc
 * @returns {Promise<string>}
 */
export async function regenerateOverview(doc) {
  const sections = await buildSections();
  let out = doc;
  for (const [name, body] of Object.entries(sections)) {
    if (typeof body === "string") out = replaceSection(out, name, body);
  }
  return out;
}
