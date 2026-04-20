// @ts-check

/** @typedef {import("./extract-hooks.mjs").HooksSnapshot} HooksSnapshot */

/**
 * @param {HooksSnapshot} snap
 * @returns {string}
 */
export function renderHooks(snap) {
  const header = ["| Event | Hook | Matcher | failClosed | Timeout |", "|---|---|---|---|---|"];
  const rows = snap.entries.map((h) => {
    const matcher = h.matcher ? `\`${h.matcher}\`` : "—";
    const fc = h.failClosed ? "yes" : "no";
    const timeout = h.timeout != null ? `${h.timeout}s` : "—";
    return `| ${h.event} | \`${h.hookId}\` | ${matcher} | ${fc} | ${timeout} |`;
  });
  const omits = snap.failClosedCoverage.omitting.map((o) => `\`${o}\``).join(", ");
  const tail = [
    "",
    `**failClosed coverage: ${snap.failClosedCoverage.percent}%**${omits ? ` — omitting: ${omits}.` : "."}`,
    "",
    '_(Auto-generated from `hooks/hooks-cursor.json`. Any claim of "all failClosed" above must match this table or the build fails.)_',
  ];
  return [...header, ...rows, ...tail].join("\n");
}
