import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const DAEMON_URL = "http://localhost:8480";

// HTTP client helper
async function daemonRequest(
  path: string,
  method: string = "GET",
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${DAEMON_URL}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`Daemon error: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

// Ensure daemon is running
async function ensureDaemon(): Promise<boolean> {
  try {
    await daemonRequest("/health");
    return true;
  } catch {
    // Try to start daemon via Docker
    const { execSync, spawn } = await import("child_process");
    const projectDir = "/home/gabrielchorens/projects/plugin_workspace/paradius-cursor-plugin";
    
    try {
      // Check if container already exists but stopped
      try {
        execSync("docker rm -f paradius-daemon 2>/dev/null", { stdio: "ignore" });
      } catch {}
      
      // Start MuninnDB if not running
      try {
        await fetch("http://localhost:8475/api/health");
      } catch {
        execSync(
          'docker run -d --rm --name muninndb --network host -e MUNINN_LISTEN_ADDR=0.0.0.0:8475 -v muninn-data:/data ghcr.io/lexlapax/muninndb:latest',
          { stdio: "ignore" }
        );
        await new Promise(r => setTimeout(r, 3000));
      }
      
      // Start daemon container
      spawn("docker", [
        "run", "-d", "--rm",
        "-v", `${projectDir}:/app`,
        "-v", `${process.env.HOME}/.paradius:/root/.paradius`,
        "-w", "/app",
        "--network", "host",
        "--name", "paradius-daemon",
        "gradle:8.10-jdk17",
        "gradle", "run", "--args=daemon", "--no-daemon"
      ], {
        detached: true,
        stdio: "ignore",
      }).unref();
      
      // Wait for daemon (up to 60s for first compile)
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 500));
        try {
          await daemonRequest("/health");
          return true;
        } catch {}
      }
    } catch (e) {
      console.error("Failed to start daemon:", e);
    }
    
    return false;
  }
}

// Create MCP server
const server = new Server(
  { name: "paradius", version: "3.0.0" },
  { capabilities: { tools: {} } }
);

// Define tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "paradius_status",
      description: "Get Paradius daemon status",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "paradius_start_session",
      description: "Start a new Paradius session with a goal",
      inputSchema: {
        type: "object",
        properties: {
          goal: { type: "string", description: "What you want to accomplish" },
          name: { type: "string", description: "Optional session name" },
        },
        required: ["goal"],
      },
    },
    {
      name: "paradius_dispatch",
      description: "Dispatch a task to Cursor Agent via Paradius",
      inputSchema: {
        type: "object",
        properties: {
          task: { type: "string", description: "Task to perform" },
          taskType: {
            type: "string",
            enum: ["PLAN", "IMPLEMENT", "REVIEW", "TEST", "EXPLORE"],
            description: "Type of task",
          },
          mode: {
            type: "string",
            enum: ["CUBA", "ECONOMY", "STANDARD", "MAX"],
            description: "Execution mode (cost/quality tradeoff)",
          },
        },
        required: ["task"],
      },
    },
    {
      name: "paradius_pause",
      description: "Pause the current session",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "paradius_resume",
      description: "Resume a paused session",
      inputSchema: {
        type: "object",
        properties: {
          correction: { type: "string", description: "Optional correction to apply" },
        },
      },
    },
    {
      name: "paradius_abort",
      description: "Abort the current session",
      inputSchema: { type: "object", properties: {} },
    },
    {
      name: "paradius_feedback",
      description: "Provide feedback on the session",
      inputSchema: {
        type: "object",
        properties: {
          rating: { type: "number", description: "-1 (bad), 0 (neutral), 1 (good)" },
          note: { type: "string", description: "Optional feedback note" },
        },
        required: ["rating"],
      },
    },
  ],
}));

// Current session state (per MCP instance)
let currentSessionId: string | null = null;
let currentWorkspace: string = process.cwd();

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (!(await ensureDaemon())) {
    return {
      content: [{ type: "text", text: "Error: Could not start Paradius daemon" }],
      isError: true,
    };
  }

  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "paradius_status": {
        const status = await daemonRequest("/status");
        return {
          content: [{ type: "text", text: JSON.stringify(status, null, 2) }],
        };
      }

      case "paradius_start_session": {
        const session = await daemonRequest("/sessions", "POST", {
          workspace: currentWorkspace,
          goal: (args as { goal: string; name?: string }).goal,
          name: (args as { goal: string; name?: string }).name,
        }) as { id: string; goal: string };
        
        currentSessionId = session.id;
        
        return {
          content: [{
            type: "text",
            text: `Session started: ${session.id}\nGoal: ${session.goal}`,
          }],
        };
      }

      case "paradius_dispatch": {
        if (!currentSessionId) {
          return {
            content: [{ type: "text", text: "No active session. Start one first." }],
            isError: true,
          };
        }

        const dispatchArgs = args as {
          task: string;
          taskType?: string;
          mode?: string;
        };

        const result = await daemonRequest("/dispatch", "POST", {
          sessionId: currentSessionId,
          task: dispatchArgs.task,
          taskType: dispatchArgs.taskType || "IMPLEMENT",
          mode: dispatchArgs.mode || "STANDARD",
        }) as { success: boolean; output: string; error?: string };

        if (result.success) {
          return {
            content: [{ type: "text", text: `✓ Task completed\n\n${result.output}` }],
          };
        } else {
          return {
            content: [{ type: "text", text: `✗ Task failed: ${result.error}` }],
            isError: true,
          };
        }
      }

      case "paradius_pause": {
        if (!currentSessionId) {
          return {
            content: [{ type: "text", text: "No active session to pause" }],
          };
        }
        await daemonRequest(`/sessions/${currentSessionId}/pause`, "POST");
        return {
          content: [{ type: "text", text: "Session paused" }],
        };
      }

      case "paradius_resume": {
        if (!currentSessionId) {
          // Try to find a paused session
          const sessions = await daemonRequest(
            `/sessions?workspace=${encodeURIComponent(currentWorkspace)}`
          ) as Array<{ id: string; status: string }>;
          
          const paused = sessions.find(s => s.status === "PAUSED");
          if (paused) {
            currentSessionId = paused.id;
          } else {
            return {
              content: [{ type: "text", text: "No paused session to resume" }],
            };
          }
        }
        
        const correction = (args as { correction?: string }).correction;
        await daemonRequest(`/sessions/${currentSessionId}/resume`, "POST", {
          correction,
        });
        
        return {
          content: [{ type: "text", text: "Session resumed" }],
        };
      }

      case "paradius_abort": {
        if (!currentSessionId) {
          return {
            content: [{ type: "text", text: "No active session to abort" }],
          };
        }
        await daemonRequest(`/sessions/${currentSessionId}/abort`, "POST");
        const abortedId = currentSessionId;
        currentSessionId = null;
        return {
          content: [{ type: "text", text: `Session aborted: ${abortedId}` }],
        };
      }

      case "paradius_feedback": {
        if (!currentSessionId) {
          return {
            content: [{ type: "text", text: "No session for feedback" }],
          };
        }
        const feedbackArgs = args as { rating: number; note?: string };
        await daemonRequest(`/sessions/${currentSessionId}/feedback`, "POST", {
          rating: feedbackArgs.rating,
          note: feedbackArgs.note,
        });
        return {
          content: [{ type: "text", text: "Feedback recorded" }],
        };
      }

      default:
        return {
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (error) {
    return {
      content: [{
        type: "text",
        text: `Error: ${error instanceof Error ? error.message : String(error)}`,
      }],
      isError: true,
    };
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
