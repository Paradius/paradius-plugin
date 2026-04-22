import { failureOutput } from "../../dispatcher/dispatch-output.js";
import type { DispatchInput, DispatchOutput } from "../../dispatcher/types.js";
import { generateDispatchId, resolveToolSessionIdFromShards } from "../../lib/session-state.js";
import { runPluginUpdaterLifecycle } from "./index.js";

export type PluginUpdaterLifecycleFn = (input: {
  sessionId: string;
  dispatchId: string;
  env?: NodeJS.ProcessEnv;
}) => Promise<{ ok: boolean; message: string }>;

export async function dispatchPluginUpdater(
  _args: DispatchInput,
  deps: { pluginUpdaterLifecycle: PluginUpdaterLifecycleFn },
): Promise<DispatchOutput> {
  const sessionId = await resolveToolSessionIdFromShards(process.env);
  const dispatchId = generateDispatchId();

  try {
    const r = await deps.pluginUpdaterLifecycle({
      sessionId,
      dispatchId,
      env: process.env,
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
