import type { DispatchErrorCode, DispatchOutput } from "./types.js";

export function failureOutput(
  code: DispatchErrorCode,
  message: string,
  partial: Partial<DispatchOutput> = {},
): DispatchOutput {
  const tail = partial.error?.non_json_stdout_tail;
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
      ...(tail && tail.length > 0 ? { non_json_stdout_tail: tail } : {}),
    },
  };
}
