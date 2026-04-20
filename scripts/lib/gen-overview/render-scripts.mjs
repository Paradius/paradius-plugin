// @ts-check
/**
 * @param {{ scripts: Record<string, string> }} snap
 * @returns {string}
 */
export function renderScripts(snap) {
  const names = Object.keys(snap.scripts)
    .filter((n) => n.startsWith("paradius") || ["sync", "doctor"].includes(n))
    .sort();
  return [
    "| Script | Command |",
    "|---|---|",
    ...names.map((n) => `| \`${n}\` | \`${snap.scripts[n]}\` |`),
  ].join("\n");
}
