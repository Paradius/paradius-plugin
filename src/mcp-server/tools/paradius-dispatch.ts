import { failureOutput } from "../../dispatcher/dispatch-output.js";
import { runDispatch } from "../../dispatcher/session.js";
import {
  DispatchInputSchema,
  type DispatchOutput,
  normalizeMcpDispatchInput,
} from "../../dispatcher/types.js";
import {
  type PluginUpdaterLifecycleFn,
  dispatchPluginUpdater,
} from "../../roles/plugin-updater/dispatch-wiring.js";
import { runPluginUpdaterLifecycle } from "../../roles/plugin-updater/index.js";

export const PARADIUS_DISPATCH_TOOL = {
  name: "paradius_dispatch",
  description:
    "Deterministic subagent dispatcher. Validates role, enforces budget/rules/MCP profile, and runs the " +
    "role's configured model via `agent --print`. Returns a structured DispatchOutput.",
  inputSchema: {
    type: "object",
    properties: {
      role: { type: "string", description: "Paradius role name." },
      task: { type: "string", description: "Full task description for the subagent." },
      context: { type: "array", items: { type: "string" }, description: "Optional context lines." },
      profile: {
        type: "string",
        enum: ["simpl", "core"],
        description:
          "Override profile detection (priority over PARADIUS_PROFILE env and .paradius-profile marker).",
      },
      timeout_ms: {
        type: "number",
        description:
          "Hard timeout for the subagent run in ms (defaults to role.timeout_ms or 900000).",
      },
      subtask_id: {
        type: "string",
        description:
          "When set, ties assistant output to budget.active_plan subtasks (decisions propagation).",
      },
      decisions: {
        type: "array",
        items: { type: "string", maxLength: 1024 },
        maxItems: 50,
        description: "Optional planner decisions strings (max 50 items, 1024 chars each).",
      },
      model_override: {
        type: "string",
        minLength: 1,
        description:
          "Override the role's model. Accepts a symbolic alias (COMPOSER, SONNET, FALLBACK) or a literal cursor-agent slug. Use after a CLI_RATE_LIMITED error to retry on the free tier without editing config.",
      },
      updater: {
        type: "object",
        properties: {
          changeLines: {
            type: "array",
            items: { type: "string", maxLength: 200 },
            maxItems: 20,
          },
        },
      },
      subproject_cwd: {
        type: "string",
        minLength: 1,
        description:
          "Optional absolute path to a submodule inside the workspace (e.g. '/path/to/monorepo/flo'). When set, capability detection runs against this directory, and cursor-agent is spawned with it as cwd and --workspace. Must resolve to a directory strictly under the workspace root. Use for monorepos where Flutter/Kotlin modules live in submodules without root-level manifests.",
      },
      routing_ack: {
        type: "string",
        minLength: 1,
        maxLength: 500,
        description:
          "Short attestation that routing was produced by the `orchestrator` skill. Required by before-mcp-dispatch for executor-tier modify dispatches. Examples: 'orchestrator:<one-line summary>', 'fast-exit:<reason>', 'bypass:<reason>'.",
      },
    },
    required: ["role", "task"],
  },
} as const;

export interface HandleParadiusDispatchDeps {
  pluginUpdaterLifecycle?: PluginUpdaterLifecycleFn;
}

export async function handleParadiusDispatch(
  rawArgs: unknown,
  deps: HandleParadiusDispatchDeps = {},
): Promise<DispatchOutput> {
  const parsed = DispatchInputSchema.safeParse(normalizeMcpDispatchInput(rawArgs));
  if (!parsed.success) {
    return failureOutput("INVALID_ARGUMENT", parsed.error.message);
  }
  if (parsed.data.role === "plugin-updater") {
    return dispatchPluginUpdater(parsed.data, {
      pluginUpdaterLifecycle: deps.pluginUpdaterLifecycle ?? runPluginUpdaterLifecycle,
    });
  }
  return runDispatch(parsed.data);
}
