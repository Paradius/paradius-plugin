import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath } from "../config/budget.js";
import {
  InvalidRoleError,
  canonicalDispatchRole,
  resolveDispatchRoleConfig,
  reviewerPackFromContext,
} from "../config/roles/index.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { detectCapabilities } from "../config/workspace/capabilities.js";
import { resolveModelId } from "../config/workspace/models.js";
import { resolveProfile } from "../config/workspace/profiles.js";
import { type Logger, createLogger, logParadius } from "../lib/logger.js";
import { nestedOpusDenyForModelId } from "../lib/nested-opus-guard.js";
import { loadRules } from "../lib/rule-loader.js";
import { generateDispatchId, resolveSessionId, sessionDir } from "../lib/session-state.js";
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

export interface BuildPrintEnvInput {
  baseEnv: Record<string, string | undefined>;
  dispatchId: string;
  role: string;
  parentSessionId: string;
  subtaskId?: string;
  sessionDir: string;
}

/** Pure helper: env vars passed to `cursor-agent` / print client spawns. */
export function buildPrintEnv(input: BuildPrintEnvInput): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.baseEnv)) {
    if (typeof v === "string") env[k] = v;
  }
  env.PARADIUS_SUBAGENT_DISPATCH_ID = input.dispatchId;
  env.PARADIUS_SUBAGENT_SESSION = "1";
  env.PARADIUS_SUBAGENT_ROLE = input.role;
  env.PARADIUS_SUBAGENT_PARENT_SESSION = input.parentSessionId;
  env.PARADIUS_PARENT_DISPATCH_ID = input.dispatchId;
  env.PARADIUS_SESSION_DIR = input.sessionDir;
  if (input.subtaskId !== undefined) env.PARADIUS_SUBTASK_ID = input.subtaskId;
  return env;
}

export async function runDispatch(
  input: DispatchInput,
  deps?: RunDispatchDeps,
): Promise<DispatchOutput> {
  const parsedIn = DispatchInputSchema.safeParse(input);
  if (!parsedIn.success) return failureOutput("INVALID_ARGUMENT", parsedIn.error.message);
  const cwd = deps?.cwd ?? process.cwd();
  const assetsDir =
    deps?.assetsDir ?? join(fileURLToPath(new URL("../../assets", import.meta.url)));
  const env = deps?.env ?? process.env;

  const [profileDetection, capabilities] = await Promise.all([
    resolveProfile({ profile: parsedIn.data.profile }, cwd, env),
    detectCapabilities(cwd),
  ]);
  const pack = reviewerPackFromContext(profileDetection.profile, capabilities);
  let role: RoleConfig;
  try {
    role = resolveDispatchRoleConfig(parsedIn.data.role, pack);
  } catch (err) {
    if (err instanceof InvalidRoleError) return failureOutput("INVALID_ROLE", err.message);
    throw err;
  }

  const requestedRole = parsedIn.data.role;
  const canonicalRole = canonicalDispatchRole(requestedRole);

  const parentDispatchId = env.PARADIUS_PARENT_DISPATCH_ID?.trim() || undefined;
  const dispatchId = generateDispatchId();
  if (parentDispatchId) {
    const deny = nestedOpusDenyForModelId(resolveModelId(role.model));
    if (deny) {
      return failureOutput("NO_OPUS_NESTED", deny);
    }
  }
  const sessionId = resolveSessionId(env);
  const sDir = sessionDir(sessionId, cwd);
  const budget = deps?.budget ?? new Budget(getBudgetPath(cwd, sessionId), { sessionId });
  const reservation = await budget.reserve(dispatchId, requestedRole);
  if (!reservation.ok) {
    const reason =
      reservation.reason === "SESSION_CAP" ? "session dispatch cap" : "role dispatch cap";
    return failureOutput("BUDGET_EXCEEDED", reason);
  }
  const enforcement = resolveEnforcement(role);
  let agentBody: string;
  try {
    agentBody = await readFile(join(assetsDir, "agents", `${canonicalRole}.md`), "utf8");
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
      role: canonicalRole,
    });
  } catch (err) {
    return failureOutput("INVALID_ROLE", err instanceof Error ? err.message : String(err));
  }
  const promptText = buildPrompt({
    roleName: canonicalRole,
    roleBodyMd: agentBody,
    profile: profileDetection.profile,
    rules,
    task: parsedIn.data.task,
    contextFiles: parsedIn.data.context ?? [],
  });
  const ownedLogger = !deps?.logger;
  const logger = deps?.logger ?? (await createLogger({ sessionId, logDir: join(sDir, "logs") }));
  const printEnv = buildPrintEnv({
    baseEnv: env as Record<string, string | undefined>,
    dispatchId,
    role: canonicalRole,
    parentSessionId: sessionId,
    sessionDir: sDir,
    ...(parsedIn.data.subtaskId !== undefined ? { subtaskId: parsedIn.data.subtaskId } : {}),
  });
  const client = (deps?.clientFactory ?? ((o: PrintClientOptions) => new PrintClient(o)))({
    cwd,
    logger,
    env: printEnv,
  });
  const startedAt = Date.now();
  const startedAtIso = new Date(startedAt).toISOString();
  const taskAbbrev = parsedIn.data.task.slice(0, 80);
  const timeoutMs = parsedIn.data.timeout_ms ?? role.timeout_ms ?? 900_000;
  await logParadius(cwd, {
    event: "mcp.dispatch.start",
    sessionId,
    dispatchId,
    parentId: parentDispatchId ?? null,
    role: requestedRole,
    tier: role.tier,
    tokensEst: Math.max(1, Math.ceil(parsedIn.data.task.length / 4)),
  });
  return runPrintSessionFlow({
    client,
    logger,
    ownedLogger,
    budget,
    roleName: requestedRole,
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
