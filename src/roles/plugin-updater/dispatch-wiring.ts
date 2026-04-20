import { failureOutput } from "../../dispatcher/dispatch-output.js";
import type { DispatchInput, DispatchOutput } from "../../dispatcher/types.js";
import { generateDispatchId, resolveSessionId } from "../../lib/session-state.js";
import { runPluginUpdaterLifecycle } from "./index.js";

export type PluginUpdaterLifecycleFn = (input: {
  sessionId: string;
  dispatchId: string;
  env?: NodeJS.ProcessEnv;
  changeLines?: string[];
}) => Promise<{ ok: boolean; message: string }>;

export async function dispatchPluginUpdater(
  args: DispatchInput,
  deps: { pluginUpdaterLifecycle: PluginUpdaterLifecycleFn },
): Promise<DispatchOutput> {
  const sessionId = resolveSessionId(process.env);
  const dispatchId = generateDispatchId();
  const changeLines = args.updater?.changeLines;

  try {
    const r = await deps.pluginUpdaterLifecycle({
      sessionId,
      dispatchId,
      env: process.env,
      ...(changeLines ? { changeLines } : {}),
    });
    if (!r.ok) return failureOutput("PLUGIN_UPDATER_LIFECYCLE_FAILED", r.message);
    return {
      ok: true,
      result: r.message,
      session_id: sessionId,
      duration_ms: 0,
      usage: { input: 0, output: 0, cacheRead: 0 },
      tool_calls: 0,
      breadcrumb_path: "",
      decisions: [],
    };
  } catch (err) {
    return failureOutput(
      "PLUGIN_UPDATER_LIFECYCLE_FAILED",
      err instanceof Error ? err.message : String(err),
    );
  }
}
