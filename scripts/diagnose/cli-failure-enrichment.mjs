import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * When `cursor-agent --print` fails, the dispatcher must classify
 * stderr into a concrete bucket (CLI_RATE_LIMITED / CLI_UNAUTHENTICATED /
 * CLI_NETWORK) and attach a `recovery` block that the orchestrating agent
 * can translate into user-facing choices. Without this, agents see only
 * the raw stderr tail and auto-retry or guess, causing either model-tier
 * whiplash or silent stalls.
 *
 * Probe contract (module-level, no subprocess spawn):
 *
 *   1. `buildCliFailure` on a rate-limit fixture returns code
 *      `CLI_RATE_LIMITED`, a non-empty `hint`, and a `recovery.actions`
 *      list whose first entry is a `redispatch` with
 *      `model_override: "FALLBACK"`.
 *   2. `buildCliFailure` on an auth-error fixture returns
 *      `CLI_UNAUTHENTICATED` with a `/paradius-auth-cli` action.
 *   3. `buildCliFailure` on uncategorized stderr returns `UNKNOWN` with
 *      no `recovery` (so agents don't propose a bogus fallback).
 *   4. `DispatchOutputSchema` accepts a failure payload that carries
 *      `error.hint` and `error.recovery`, confirming the schema extension.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "cli-failure-enrichment",
    title: "CLI subprocess failures are classified and carry a recovery block",
    severity: /** @type {const} */ ("P0"),
  };

  const evidence = {};
  let ok = true;
  let summary;

  try {
    const enrichMod = await import(
      pathToFileURL(join(ctx.distDir, "dispatcher", "enrich-failure.mjs")).href
    );
    const outputMod = await import(
      pathToFileURL(join(ctx.distDir, "dispatcher", "dispatch-output.mjs")).href
    );
    const typesMod = await import(pathToFileURL(join(ctx.distDir, "dispatcher", "types.mjs")).href);

    /** Minimal PrintRemoteError-ish stub; enrichFailure only reads what it needs. */
    const fakePe = (stderr, nonJsonTail = []) => ({
      message: "cursor-agent exited 1",
      nonJsonTail,
      stderrTail: () => stderr,
    });

    const rate = enrichMod.buildCliFailure(
      new Error("rate"),
      "rate",
      fakePe([
        "b: You've hit your usage limit. Switch to a different model to continue with Sonnet.",
      ]),
    );
    evidence.rate = { code: rate.code, firstAction: rate.recovery?.actions?.[0] };
    if (
      rate.code !== "CLI_RATE_LIMITED" ||
      !rate.hint ||
      rate.recovery?.actions?.[0]?.kind !== "redispatch" ||
      rate.recovery?.actions?.[0]?.args?.model_override !== "FALLBACK"
    ) {
      ok = false;
      summary = `rate-limit enrichment shape regressed: ${JSON.stringify(rate)}`;
    }

    if (ok) {
      const auth = enrichMod.buildCliFailure(
        new Error("auth"),
        "auth",
        fakePe(["error: not authenticated, please log in"]),
      );
      evidence.auth = { code: auth.code, firstAction: auth.recovery?.actions?.[0] };
      if (
        auth.code !== "CLI_UNAUTHENTICATED" ||
        auth.recovery?.actions?.[0]?.kind !== "slash_command" ||
        auth.recovery?.actions?.[0]?.command !== "/paradius-auth-cli"
      ) {
        ok = false;
        summary = `unauth enrichment shape regressed: ${JSON.stringify(auth)}`;
      }
    }

    if (ok) {
      const unknown = enrichMod.buildCliFailure(
        new Error("x"),
        "x",
        fakePe(["some random stack trace line 42"]),
      );
      evidence.unknown = { code: unknown.code, hasRecovery: !!unknown.recovery };
      if (unknown.code !== "UNKNOWN" || unknown.recovery !== undefined) {
        ok = false;
        summary = `UNKNOWN path leaked a recovery block: ${JSON.stringify(unknown)}`;
      }
    }

    if (ok) {
      const payload = outputMod.failureOutput("CLI_RATE_LIMITED", "rate", {
        duration_ms: 123,
        error: {
          code: "CLI_RATE_LIMITED",
          message: "rate",
          stderr_tail: ["usage limit hit"],
          hint: "use FALLBACK",
          recovery: {
            fallback_model: "FALLBACK",
            actions: [
              {
                kind: "redispatch",
                label: "retry on free tier",
                args: { model_override: "FALLBACK" },
              },
            ],
          },
        },
      });
      const parsed = typesMod.DispatchOutputSchema.safeParse(payload);
      evidence.schemaAccepts = parsed.success;
      if (!parsed.success) {
        ok = false;
        summary = `DispatchOutputSchema rejected enriched payload: ${parsed.error.message}`;
      }
    }

    if (ok) summary = "classifier wired, recovery block shape validated by schema";
  } catch (err) {
    ok = false;
    summary = `probe threw: ${err instanceof Error ? err.message : String(err)}`;
    evidence.throwMessage = summary;
  }

  return result({
    ...base,
    status: ok ? "pass" : "fail",
    summary: summary ?? "",
    evidence,
    nextStep: ok
      ? "None."
      : "Rebuild (`pnpm build`). Inspect `src/dispatcher/classify-stderr.ts` and `enrich-failure.ts` for changes that break the contract above.",
  });
}
