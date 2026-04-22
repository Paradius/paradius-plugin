import type { DispatchErrorCode, DispatchOutput } from "./types.js";

/**
 * Build a failure {@link DispatchOutput}. Callers MAY pass `partial.duration_ms`
 * to preserve elapsed-time observability (defaults to 0 only when we genuinely
 * have no data — e.g. the request was rejected before we spawned anything).
 *
 * Error-side diagnostics on `partial.error` are merged: `non_json_stdout_tail`,
 * `stderr_tail`, `hint`, and `recovery` are forwarded when present and
 * non-empty, so the caller sees WHY `cursor-agent` failed (Bug 16) and WHAT
 * to offer the user next (classifier + recovery block).
 */
export function failureOutput(
  code: DispatchErrorCode,
  message: string,
  partial: Partial<DispatchOutput> = {},
): DispatchOutput {
  const stdoutTail = partial.error?.non_json_stdout_tail;
  const stderrTail = partial.error?.stderr_tail;
  const hint = partial.error?.hint;
  const recovery = partial.error?.recovery;
  const { error: _dropErr, ...restPartial } = partial;
  return {
    ok: false,
    result: "",
    session_id: "",
    duration_ms: 0,
    usage: { input: 0, output: 0, cacheRead: 0 },
    tool_calls: 0,
    breadcrumb_path: "",
    ...restPartial,
    error: {
      code,
      message,
      ...(stdoutTail && stdoutTail.length > 0 ? { non_json_stdout_tail: stdoutTail } : {}),
      ...(stderrTail && stderrTail.length > 0 ? { stderr_tail: stderrTail } : {}),
      ...(hint ? { hint } : {}),
      ...(recovery ? { recovery } : {}),
    },
  };
}
