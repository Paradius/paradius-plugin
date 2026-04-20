// @ts-check
/** @typedef {import("./extract-knowledge-packs.mjs").KnowledgePack} KnowledgePack */
/**
 * @param {KnowledgePack[]} packs
 * @returns {string}
 */
export function renderKnowledgePacks(packs) {
  return [
    "| Pack | Mini-guides | `_index.md` | `OVERVIEW.md` |",
    "|---|---|---|---|",
    ...packs.map(
      (p) =>
        `| \`${p.name}\` | ${p.miniGuideCount} | ${p.hasIndex ? "yes" : "no"} | ${p.hasOverview ? "yes" : "no"} |`,
    ),
  ].join("\n");
}
