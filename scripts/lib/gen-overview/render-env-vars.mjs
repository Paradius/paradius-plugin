// @ts-check
/** @typedef {import("./extract-env-vars.mjs").EnvVar} EnvVar */
/**
 * @param {EnvVar[]} vars
 * @returns {string}
 */
export function renderEnvVars(vars) {
  return [
    "| Env var | Readers |",
    "|---|---|",
    ...vars.map((v) => `| \`${v.name}\` | ${v.readers.map((r) => `\`${r}\``).join(", ")} |`),
  ].join("\n");
}
