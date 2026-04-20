import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath } from "../config/budget.js";
import { InvalidRoleError, resolveRole } from "../config/roles/index.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { detectCapabilities } from "../config/workspace/capabilities.js";
import { resolveModelId } from "../config/workspace/models.js";
import { resolveProfile } from "../config/workspace/profiles.js";
import { type Logger, createLogger, logParadius } from "../lib/logger.js";
import { nestedOpusDenyForModelId } from "../lib/nested-opus-guard.js";
import { loadRules } from "../lib/rule-loader.js";
import { resolveSessionId, sessionDir } from "../lib/session-state.js";
import { failureOutput } from "./dispatch-output.js";
import { resolveEnforcement } from "./permissions.js";
import { PrintClient, type PrintClientOptions } from "./print-client.js";
import { runPrintSessionFlow } from "./print-session.js";
import { buildPrompt } from "./prompt.js";
import { type DispatchInput, DispatchInputSchema, type DispatchOutput } from "./types.js";

export interface RunDispatchDeps {
  cwd?: string;
  assetsDir?: string;
  env?: NodeJS.ProcessEnv;
  logger?: Logger;
  budget?: Budget;
  clientFactory?: (opts: PrintClientOptions) => PrintClient;
}

export async function runDispatch(
  input: DispatchInput,
  deps?: RunDispatchDeps,
): Promise<DispatchOutput> {
  const parsedIn = DispatchInputSchema.safeParse(input);
  if (!parsedIn.success) return failureOutput("UNKNOWN", parsedIn.error.message);
  let role: RoleConfig;
  try {
    role = resolveRole(parsedIn.data.role);
  } catch (err) {
    if (err instanceof InvalidRoleError) return failureOutput("INVALID_ROLE", err.message);
    throw err;
  }
  const cwd = deps?.cwd ?? process.cwd();
  const assetsDir =
    deps?.assetsDir ?? join(fileURLToPath(new URL("../../assets", import.meta.url)));
  const env = deps?.env ?? process.env;
  const parentDispatchId = env.PARADIUS_PARENT_DISPATCH_ID?.trim() || undefined;
  const dispatchId = randomUUID();
  if (parentDispatchId) {
    const deny = nestedOpusDenyForModelId(resolveModelId(role.model));
    if (deny) {
      return failureOutput("UNKNOWN", deny);
    }
  }
  const [profileDetection, capabilities] = await Promise.all([
    resolveProfile({ profile: parsedIn.data.profile }, cwd, env),
    detectCapabilities(cwd),
  ]);
  const sessionId = resolveSessionId(env);
  const sDir = sessionDir(sessionId, cwd);
  const budget = deps?.budget ?? new Budget(getBudgetPath(cwd, sessionId), { sessionId });
  const check = await budget.check(parsedIn.data.role);
  if (!check.ok) {
    const reason = check.reason === "SESSION_CAP" ? "session dispatch cap" : "role dispatch cap";
    return failureOutput("BUDGET_EXCEEDED", reason);
  }
  const enforcement = resolveEnforcement(role);
  let agentBody: string;
  try {
    agentBody = await readFile(join(assetsDir, "agents", `${parsedIn.data.role}.md`), "utf8");
  } catch {
    return failureOutput("UNKNOWN", "missing agent md");
  }
  let rules: string;
  try {
    rules = await loadRules({
      tokens: role.rules,
      assetsDir: join(assetsDir, "rules"),
      profile: profileDetection.profile,
      capabilities,
      tier: role.tier,
      role: parsedIn.data.role,
    });
  } catch (err) {
    return failureOutput("INVALID_ROLE", err instanceof Error ? err.message : String(err));
  }
  const promptText = buildPrompt({
    roleName: parsedIn.data.role,
    roleBodyMd: agentBody,
    profile: profileDetection.profile,
    rules,
    task: parsedIn.data.task,
    contextFiles: parsedIn.data.context ?? [],
  });
  const ownedLogger = !deps?.logger;
  const logger = deps?.logger ?? (await createLogger({ sessionId, logDir: join(sDir, "logs") }));
  const printEnv: Record<string, string> = {
    ...(env as Record<string, string>),
    PARADIUS_SUBAGENT_DISPATCH_ID: dispatchId,
    PARADIUS_SUBAGENT_SESSION: "1",
    PARADIUS_SUBAGENT_ROLE: parsedIn.data.role,
    PARADIUS_SUBAGENT_PARENT_SESSION: sessionId,
    PARADIUS_PARENT_DISPATCH_ID: dispatchId,
  };
  const client = (deps?.clientFactory ?? ((o: PrintClientOptions) => new PrintClient(o)))({
    cwd,
    logger,
    env: printEnv,
  });
  const startedAt = Date.now();
  const startedAtIso = new Date(startedAt).toISOString();
  const taskAbbrev = parsedIn.data.task.slice(0, 80);
  const timeoutMs = parsedIn.data.timeout_ms ?? role.timeout_ms ?? 900_000;
  logParadius(cwd, {
    event: "mcp.dispatch.start",
    sessionId,
    dispatchId,
    parentId: parentDispatchId ?? null,
    role: parsedIn.data.role,
    tier: role.tier,
    tokensEst: Math.max(1, Math.ceil(parsedIn.data.task.length / 4)),
  });
  return runPrintSessionFlow({
    client,
    logger,
    ownedLogger,
    budget,
    roleName: parsedIn.data.role,
    role,
    enforcement,
    promptText,
    sDir,
    startedAt,
    startedAtIso,
    dispatchId,
    parentDispatchId,
    timeoutMs,
    taskAbbrev,
    cwd,
    sessionId,
    subtaskId: parsedIn.data.subtaskId,
  });
}
