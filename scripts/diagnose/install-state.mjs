import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { result } from "./lib.mjs";

/**
 * `.paradius-install-state.json` must exist in the install dir after a successful
 * `pnpm paradius-install`, with parseable JSON and valid commit metadata.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "install-state",
    title: "Install state file (.paradius-install-state.json) present and valid",
    severity: /** @type {const} */ ("P2"),
  };

  const path = join(ctx.installDir, ".paradius-install-state.json");

  let raw;
  try {
    await stat(path);
    raw = await readFile(path, "utf8");
  } catch (err) {
    const code = /** @type {NodeJS.ErrnoException} */ (err).code;
    if (code === "ENOENT") {
      return result({
        ...base,
        status: "fail",
        summary: "install state file missing",
        evidence: { path },
        nextStep:
          "Run `pnpm paradius-install` with `PARADIUS_DEBUG_INSTALL=1`; verify recordInstallState runs and writes to this path.",
      });
    }
    return result({
      ...base,
      status: "fail",
      summary: `could not stat install state: ${err instanceof Error ? err.message : String(err)}`,
      evidence: { path },
      nextStep: "Check filesystem permissions on install dir.",
    });
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return result({
      ...base,
      status: "fail",
      summary: "install state file is not valid JSON",
      evidence: { path, parseError: err instanceof Error ? err.message : String(err) },
      nextStep: "Rerun `pnpm paradius-install`; something corrupted the state.",
    });
  }

  const sha = typeof parsed?.installed_sha === "string" ? parsed.installed_sha : "";
  const shaValid = /^[a-f0-9]{40}$/.test(sha);
  const hasVersion = typeof parsed?.tool_version === "string" && parsed.tool_version.length > 0;

  const ok = shaValid && hasVersion;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? `install state valid (sha=${sha.slice(0, 8)}, version=${parsed.tool_version})`
      : "install state present but missing installed_sha or tool_version",
    evidence: { path, parsed, shaValid, hasVersion },
    nextStep: ok ? "None." : "Inspect scripts/paradius-install.mjs recordInstallState().",
  });
}
