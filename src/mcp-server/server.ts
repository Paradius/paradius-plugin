import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { installCleanupSignals } from "../dispatcher/spawn.js";
import { PARADIUS_DISPATCH_TOOL, handleParadiusDispatch } from "./tools/paradius-dispatch.js";
import {
  PARADIUS_RECOVER_SESSION_TOOL,
  handleParadiusRecoverSession,
} from "./tools/paradius-recover.js";
import {
  PARADIUS_SESSION_COMPLETE_TOOL,
  handleParadiusSessionComplete,
} from "./tools/paradius-session-complete.js";

async function main(): Promise<void> {
  installCleanupSignals();
  const server = new Server(
    { name: "paradius", version: "2.0.0-alpha.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [PARADIUS_DISPATCH_TOOL, PARADIUS_RECOVER_SESSION_TOOL, PARADIUS_SESSION_COMPLETE_TOOL],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const name = req.params.name;
    if (name === PARADIUS_DISPATCH_TOOL.name) {
      const out = await handleParadiusDispatch(req.params.arguments);
      return {
        content: [{ type: "text", text: JSON.stringify(out) }],
        isError: !out.ok,
      };
    }
    if (name === PARADIUS_RECOVER_SESSION_TOOL.name) {
      const out = await handleParadiusRecoverSession(req.params.arguments);
      return {
        content: [{ type: "text", text: JSON.stringify(out) }],
        isError: !out.ok,
      };
    }
    if (name === PARADIUS_SESSION_COMPLETE_TOOL.name) {
      const out = await handleParadiusSessionComplete(req.params.arguments);
      return {
        content: [{ type: "text", text: JSON.stringify(out) }],
        isError: !out.ok,
      };
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            ok: false,
            error: { code: "UNKNOWN", message: `unknown tool ${name}` },
          }),
        },
      ],
      isError: true,
    };
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

void main().catch((err: unknown) => {
  process.stderr.write(
    `paradius mcp-server fatal: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
