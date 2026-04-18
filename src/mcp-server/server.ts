import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { PARADIUS_DISPATCH_TOOL, handleParadiusDispatch } from "./tools/paradius-dispatch.js";

async function main(): Promise<void> {
  const server = new Server(
    { name: "paradius", version: "2.0.0-alpha.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [PARADIUS_DISPATCH_TOOL],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    if (req.params.name !== PARADIUS_DISPATCH_TOOL.name) {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ok: false,
              error: { code: "UNKNOWN", message: `unknown tool ${req.params.name}` },
            }),
          },
        ],
        isError: true,
      };
    }
    const out = await handleParadiusDispatch(req.params.arguments);
    return {
      content: [{ type: "text", text: JSON.stringify(out) }],
      isError: !out.ok,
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
