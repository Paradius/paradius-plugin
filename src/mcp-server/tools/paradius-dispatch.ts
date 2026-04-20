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
