// @ts-check
/** @typedef {import("./extract-models.mjs").ModelsSnapshot} ModelsSnapshot */
/**
 * @param {ModelsSnapshot} snap
 * @returns {string}
 */
export function renderModels(snap) {
  const rows = snap.aliases.map((a) => `| \`${a}\` | \`${snap.ids[a]}\` |`);
  return [
    `**Model aliases: ${snap.aliasCount}**`,
    "",
    "| Alias | CLI model id |",
    "|---|---|",
    ...rows,
    "",
    "No Opus alias: Main session may be Opus (implicit); declared roles must not (enforced by `nested-opus-guard.ts`).",
  ].join("\n");
}
