// @ts-check

/** @typedef {import("./extract-roles.mjs").RolesSnapshot} RolesSnapshot */
/** @typedef {import("./extract-roles.mjs").RoleEntry} RoleEntry */

/**
 * @param {RolesSnapshot} snap
 * @returns {string}
 */
export function renderRolesTierSummary(snap) {
  return [
    "| Tier | Count |",
    "|---|---|",
    `| Coordinator | ${snap.coordinatorCount} |`,
    `| Executor | ${snap.executorCount} |`,
    "",
    `**Total: ${snap.totalCount} roles** (auto-generated from \`src/config/roles/data.ts\`).`,
  ].join("\n");
}

/**
 * @param {RolesSnapshot} snap
 * @returns {string}
 */
export function renderRolesCatalog(snap) {
  const order = ["core", "flutter", "kotlin-spring", "plugin-internal"];
  const blocks = order
    .filter((g) => (snap.groups[g]?.length ?? 0) > 0)
    .map((g) => renderGroup(g, snap.groups[g]));
  return blocks.join("\n\n");
}

/**
 * @param {string} group
 * @param {RoleEntry[]} entries
 * @returns {string}
 */
function renderGroup(group, entries) {
  const rows = entries
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => `| \`${r.name}\` | ${r.tier} | ${r.model} | ${fmtList(r.mcps)} |`)
    .join("\n");
  return [`### ${group}`, "", "| Role | Tier | Model | MCPs |", "|---|---|---|---|", rows].join(
    "\n",
  );
}

/**
 * @param {string[]} xs
 * @returns {string}
 */
function fmtList(xs) {
  if (xs.length === 0) return "—";
  return xs.map((x) => `\`${x}\``).join(", ");
}
