// @ts-check
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const rolesModuleUrl = new URL(`file://${pluginRoot}/dist/config/roles/data.mjs`);

/**
 * @typedef {Object} RoleEntry
 * @property {string} name
 * @property {"coordinator" | "executor"} tier
 * @property {string} model
 * @property {string[]} mcps
 * @property {string[]} rules
 */

/**
 * @typedef {Object} RolesSnapshot
 * @property {number} totalCount
 * @property {number} coordinatorCount
 * @property {number} executorCount
 * @property {RoleEntry[]} entries
 * @property {Record<string, RoleEntry[]>} groups
 */

/**
 * @returns {Promise<RolesSnapshot>}
 */
export async function extractRoles() {
  const mod = /** @type {{ ROLES_TABLE: Record<string, any> }} */ (
    await import(rolesModuleUrl.href)
  );
  const table = mod.ROLES_TABLE;
  const entries = Object.keys(table)
    .sort()
    .map((name) => {
      const cfg = table[name];
      return /** @type {RoleEntry} */ ({
        name,
        tier: cfg.tier,
        model: cfg.model,
        mcps: Array.isArray(cfg.mcps) ? [...cfg.mcps] : [],
        rules: Array.isArray(cfg.rules) ? [...cfg.rules] : [],
      });
    });
  const coordinators = entries.filter((r) => r.tier === "coordinator");
  const executors = entries.filter((r) => r.tier === "executor");
  const groups = groupByProfile(entries);
  return {
    totalCount: entries.length,
    coordinatorCount: coordinators.length,
    executorCount: executors.length,
    entries,
    groups,
  };
}

/**
 * @param {RoleEntry[]} entries
 * @returns {Record<string, RoleEntry[]>}
 */
function groupByProfile(entries) {
  /** @type {Record<string, RoleEntry[]>} */
  const out = {
    core: [],
    flutter: [],
    "kotlin-spring": [],
    "plugin-internal": [],
  };
  for (const r of entries) {
    if (r.name.startsWith("kotlin-spring-")) {
      out["kotlin-spring"].push(r);
    } else if (r.name.startsWith("flutter-")) {
      out.flutter.push(r);
    } else if (r.name === "plugin-updater" || r.name === "plugin-architect") {
      out["plugin-internal"].push(r);
    } else {
      out.core.push(r);
    }
  }
  return out;
}
