import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { assertHookBuilt, result, spawnHook } from "./lib.mjs";

/**
 * `session-start` must create `.cursor-session/` scaffolding (dirs) and patch `.gitignore`
 * idempotently.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "scaffold-layout",
    title: "Session scaffolding: .cursor-session/{breadcrumbs,attachments,bypass} + .gitignore",
    severity: /** @type {const} */ ("P0"),
  };

  try {
    await assertHookBuilt("session-start", ctx.distDir);
  } catch (err) {
    return result({
      ...base,
      status: "skipped",
      summary: err instanceof Error ? err.message : String(err),
      nextStep: "Run `pnpm build` and retry.",
    });
  }

  const cwd = await ctx.sandboxChild("scaffold-layout");
  await spawnHook({
    hook: "session-start",
    stdin: {},
    cwd,
    env: { PARADIUS_CWD: cwd, PARADIUS_SESSION_ID: "sess-scaffold-layout" },
  });

  const expected = ["breadcrumbs", "attachments", "bypass", "logs"];
  const dirChecks = {};
  for (const sub of expected) {
    try {
      const st = await stat(join(cwd, ".cursor-session", sub));
      dirChecks[sub] = st.isDirectory();
    } catch {
      dirChecks[sub] = false;
    }
  }
  const allDirs = Object.values(dirChecks).every(Boolean);

  // `summary.md` is INTENTIONALLY not created — the project holds a
  // `no-ghost-summary-md` invariant (see tests/unit/no-ghost-summary-md.test.mjs).
  // Scaffolding that isn't consumed by any hook/skill is forbidden.

  let gitignorePatched = false;
  try {
    const gi = await readFile(join(cwd, ".gitignore"), "utf8");
    gitignorePatched = gi.split("\n").some((l) => l.trim() === ".cursor-session/");
  } catch {
    gitignorePatched = false;
  }

  const ok = allDirs && gitignorePatched;

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: ok
      ? "scaffold dirs + gitignore are created by session-start"
      : `scaffold missing: dirs=${JSON.stringify(dirChecks)} gitignore=${gitignorePatched}`,
    evidence: { dirChecks, gitignorePatched },
    nextStep: ok
      ? "None."
      : "Wire `session-scaffold` from `src/lib/session-scaffold.ts` in `session-start.ts`; rebuild.",
  });
}
