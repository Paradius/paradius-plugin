import { failureOutput } from "../../dispatcher/dispatch-output.js";
import { runDispatch } from "../../dispatcher/session.js";
import { DispatchInputSchema, type DispatchOutput } from "../../dispatcher/types.js";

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
    },
    required: ["role", "task"],
  },
} as const;

export async function handleParadiusDispatch(rawArgs: unknown): Promise<DispatchOutput> {
  const parsed = DispatchInputSchema.safeParse(rawArgs);
  if (!parsed.success) {
    return failureOutput("INVALID_ROLE", `invalid input: ${parsed.error.message}`);
  }
  return runDispatch(parsed.data);
}
