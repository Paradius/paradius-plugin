import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * `install-status-render` must not collapse to a useless "install: unknown" when install
 * state exists but git is unavailable. It should show present + head unknown and keep
 * sha/version visible.
 *
 * Imports the compiled `dist/hooks/install-status-render.mjs` directly and asserts
 * render output for three synthetic inputs.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "install-status-without-git",
    title: "Install-status render: 'present head unknown' when git is absent",
    severity: /** @type {const} */ ("P1"),
  };

  const bin = join(ctx.distDir, "hooks", "install-status-render.mjs");
  try {
    await readFile(bin);
  } catch {
    return result({
      ...base,
      status: "skipped",
      summary: "dist/hooks/install-status-render.mjs not found — run `pnpm build`",
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const mod = await import(pathToFileURL(bin).href);
  const { renderInstallStatusLine } = mod;
  if (typeof renderInstallStatusLine !== "function") {
    return result({
      ...base,
      status: "fail",
      summary: "renderInstallStatusLine is not exported from install-status-render.mjs",
      nextStep: "Ensure src/hooks/install-status-render.ts exports renderInstallStatusLine.",
    });
  }

  const presentNoHead = renderInstallStatusLine({
    kind: "present",
    installed_sha: "a8dbba6ad8a4dae0a70b33f3f1ff6985d25e74e0",
    tool_version: "2.0.0-alpha.0",
  });
  const presentFresh = renderInstallStatusLine({
    kind: "present",
    installed_sha: "a8dbba6ad8a4dae0a70b33f3f1ff6985d25e74e0",
    head_sha: "a8dbba6ad8a4dae0a70b33f3f1ff6985d25e74e0",
    tool_version: "2.0.0-alpha.0",
  });
  const absent = renderInstallStatusLine({ kind: "absent" });

  const presentOk =
    !/unknown \(no/.test(presentNoHead) &&
    /present/.test(presentNoHead) &&
    /a8dbba6a/.test(presentNoHead);
  const freshOk = /fresh/.test(presentFresh);
  const absentOk = /unknown \(no \.paradius-install-state\.json\)/.test(absent);
  const ok = presentOk && freshOk && absentOk;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? "install-status-render treats present-without-git as 'present head=unknown'"
      : `render mismatch: presentNoHead=${JSON.stringify(presentNoHead)}`,
    evidence: { presentNoHead, presentFresh, absent },
    nextStep: ok
      ? "None."
      : "Make `head_sha` optional in `install-status-render.ts` and align `session-start` branch line; rebuild.",
  });
}
