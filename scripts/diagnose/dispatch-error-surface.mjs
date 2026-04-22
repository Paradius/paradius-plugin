import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { result } from "./lib.mjs";

/**
 * Dispatch failures must forward `cursor-agent` stderr and preserve supplied
 * `duration_ms` (not collapse to zero). This probe asserts the contract at the
 * module layer (no live `cursor-agent` spawn required):
 *
 *   1. `failureOutput(duration_ms)` is preserved when supplied.
 *   2. `failureOutput(error.stderr_tail)` is forwarded when non-empty.
 *   3. `PrintRemoteError.stderrTail()` splits multi-line stderr into a
 *      bounded array so downstream formatters can render it safely.
 *   4. `DispatchOutputSchema` accepts the new `stderr_tail` field without
 *      rejecting the payload.
 *
 * @param {import('./lib.mjs').ProbeContext} ctx
 * @returns {Promise<import('./lib.mjs').ProbeResult>}
 */
export async function probe(ctx) {
  const base = {
    id: "dispatch-error-surface",
    title: "Dispatch failures surface stderr_tail and preserved duration_ms",
    severity: /** @type {const} */ ("P0"),
  };

  const evidence = {};
  let ok = true;
  let summary;
  try {
    const distDir = ctx.distDir;
    const dispatchOutputMod = await import(
      pathToFileURL(join(distDir, "dispatcher", "dispatch-output.mjs")).href
    );
    const printClientMod = await import(
      pathToFileURL(join(distDir, "dispatcher", "print-client.mjs")).href
    );
    const typesMod = await import(pathToFileURL(join(distDir, "dispatcher", "types.mjs")).href);

    const withDuration = dispatchOutputMod.failureOutput("UNKNOWN", "agent exited 1 signal null", {
      duration_ms: 9_999,
      error: {
        code: "UNKNOWN",
        message: "agent exited 1 signal null",
        stderr_tail: ["auth: invalid token", "use cursor-agent login"],
      },
    });
    evidence.withDuration = withDuration;

    if (withDuration.duration_ms !== 9_999) {
      ok = false;
      summary = `failureOutput dropped duration_ms (got ${String(withDuration.duration_ms)})`;
    }
    if (ok && !Array.isArray(withDuration.error?.stderr_tail)) {
      ok = false;
      summary = "failureOutput did not forward error.stderr_tail";
    }

    const err = new printClientMod.PrintRemoteError(
      "agent exited 1 signal null",
      "line one\nline two\nline three",
    );
    const tail = err.stderrTail();
    evidence.stderrTail = tail;
    if (ok && (tail.length !== 3 || tail[0] !== "line one" || tail[2] !== "line three")) {
      ok = false;
      summary = `PrintRemoteError.stderrTail returned unexpected shape: ${JSON.stringify(tail)}`;
    }

    const parsed = typesMod.DispatchOutputSchema.safeParse(withDuration);
    evidence.schemaValid = parsed.success;
    if (ok && !parsed.success) {
      ok = false;
      summary = `DispatchOutputSchema rejected the payload: ${parsed.error.message}`;
    }

    if (ok) summary = "stderr_tail forwarded, duration_ms preserved, schema accepts the shape";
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
      : "Rebuild (`pnpm build`). If the failure persists, check that `dispatcher/print-session.ts` passes `duration_ms` and `err.stderrTail()` to `failureOutput` in the error/timeout/cancelled branches.",
  });
}
