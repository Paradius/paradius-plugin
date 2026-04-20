import { whichBinary } from "../lib/which.js";

export type AgentBinarySource = "override" | "env" | "cursor-agent" | "agent";

export async function resolveAgentBinary(
  override: string | undefined,
  whichFn: (name: string) => Promise<string | null> = whichBinary,
): Promise<{ command: string; source: AgentBinarySource }> {
  if (override?.trim()) {
    return { command: override.trim(), source: "override" };
  }
  const fromEnv = process.env.PARADIUS_CURSOR_AGENT_BIN?.trim();
  if (fromEnv) {
    return { command: fromEnv, source: "env" };
  }
  const cursor = await whichFn("cursor-agent");
  if (cursor) {
    return { command: cursor, source: "cursor-agent" };
  }
  const agent = await whichFn("agent");
  if (agent) {
    return { command: agent, source: "agent" };
  }
  throw new Error("Paradius: neither 'cursor-agent' nor 'agent' found on PATH. See QUICKSTART §1.");
}
