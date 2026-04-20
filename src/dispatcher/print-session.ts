import type { Budget } from "../config/budget.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { resolveModelId } from "../config/workspace/models.js";
import { type BreadcrumbInput, writeBreadcrumb } from "../lib/breadcrumb.js";
import { type Logger, logParadius } from "../lib/logger.js";
import { failureOutput } from "./dispatch-output.js";
import { createStreamAccumulator } from "./events.js";
import {
  tryParseDecisionsFromAssistantText,
  tryParsePlanFromAssistantText,
} from "./extract-plan.js";
import type { Enforcement } from "./permissions.js";
import type { PrintClient } from "./print-client.js";
import type { PrintStreamEvent } from "./print-types.js";
import type { DispatchOutput } from "./types.js";

function deferredTimeout(ms: number): { promise: Promise<"timeout">; cancel: () => void } {
  let handle: NodeJS.Timeout | undefined;
  const promise = new Promise<"timeout">((resolve) => {
    handle = setTimeout(() => resolve("timeout"), ms);
    handle.unref?.();
  });
  return {
    promise,
    cancel: () => {
      if (handle) clearTimeout(handle);
      handle = undefined;
    },
  };
}

function deferredCancel(): { promise: Promise<"cancelled">; trigger: () => void } {
  let trigger!: () => void;
  const promise = new Promise<"cancelled">((resolve) => {
    trigger = () => resolve("cancelled");
  });
  return { promise, trigger };
}

export interface RunPrintSessionFlowOpts {
  client: PrintClient;
  logger: Logger;
  ownedLogger: boolean;
  budget: Budget;
  roleName: string;
  role: RoleConfig;
  enforcement: Enforcement;
  promptText: string;
  sDir: string;
  startedAt: number;
  startedAtIso: string;
  dispatchId: string;
  parentDispatchId?: string;
  timeoutMs: number;
  taskAbbrev: string;
  cwd: string;
  sessionId: string;
  /** When set, updates `active_plan.subtasks[id]` after the dispatch completes. */
  subtaskId?: string;
  /** Override breadcrumb writer (tests); defaults to {@link writeBreadcrumb}. */
  writeBreadcrumbFn?: (opts: BreadcrumbInput) => Promise<string>;
}

async function applyBudgetAfterDispatch(
  budget: Budget,
  args: {
    roleName: string;
    dispatchId: string;
    subtaskId?: string;
    outputOk: boolean;
    plan?: ReturnType<typeof tryParsePlanFromAssistantText>;
    decisions?: string[];
    breadcrumbPath?: string;
  },
): Promise<void> {
  if (args.outputOk && args.plan && args.roleName === "planner") {
    await budget.setActivePlan({
      path: args.plan.path,
      planner_dispatch_id: args.dispatchId,
      subtasks: args.plan.subtasks.map((s) => ({
        id: s.id,
        title: s.title,
        status: "pending",
        decisions: [],
      })),
    });
  }
  if (args.subtaskId) {
    const statusForSubtask = args.outputOk ? "done" : "failed";
    try {
      await budget.updateSubtaskStatus(
        args.subtaskId,
        statusForSubtask,
        args.breadcrumbPath?.trim() ? args.breadcrumbPath : undefined,
        args.decisions && args.decisions.length > 0 ? args.decisions : undefined,
      );
    } catch (err) {
      process.stderr.write(
        `paradius: updateSubtaskStatus failed: ${err instanceof Error ? err.message : String(err)}\n`,
      );
    }
  }
}

async function recordDispatchTerminal(
  budget: Budget,
  args: {
    dispatchId: string;
    parentDispatchId?: string;
    roleName: string;
    tier: RoleConfig["tier"];
    startedAtIso: string;
    usage: { input: number; output: number; cacheRead: number };
    status: "ok" | "fail";
  },
): Promise<void> {
  await budget.appendDispatchRecord({
    id: args.dispatchId,
    parent_id: args.parentDispatchId,
    role: args.roleName,
    tier: args.tier,
    tokens_in: args.usage.input,
    tokens_out: args.usage.output,
    started_at: args.startedAtIso,
    ended_at: new Date().toISOString(),
    status: args.status,
  });
}

export async function runPrintSessionFlow(opts: RunPrintSessionFlowOpts): Promise<DispatchOutput> {
  const {
    client,
    logger,
    ownedLogger,
    budget,
    roleName,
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
    subtaskId,
    writeBreadcrumbFn,
  } = opts;
  const timeout = deferredTimeout(timeoutMs);
  const cancelGate = deferredCancel();
  try {
    const { accumulator, handleEvent } = createStreamAccumulator({
      readonly: enforcement.readonly,
    });
    let cancelledByUs = false;
    const onEvt = (evt: PrintStreamEvent) => {
      if (handleEvent(evt).cancelRequested && !cancelledByUs) {
        cancelledByUs = true;
        cancelGate.trigger();
        client.kill();
      }
    };
    client.on("event", onEvt);
    const runPromise = client
      .run({
        prompt: promptText,
        model: resolveModelId(role.model),
        mode: enforcement.modeId === "agent" ? undefined : enforcement.modeId,
      })
      .then(() => ({ kind: "ok" as const }))
      .catch((err: unknown) => ({
        kind: "error" as const,
        message: err instanceof Error ? err.message : String(err),
      }));
    const raced = await Promise.race([
      runPromise,
      timeout.promise.then(() => ({ kind: "timeout" as const })),
      cancelGate.promise.then(() => ({ kind: "cancelled" as const })),
    ]);
    void runPromise.catch(() => {});
    timeout.cancel();
    client.off("event", onEvt);
    if (raced.kind === "timeout") {
      client.kill();
      logParadius(cwd, {
        event: "mcp.dispatch.end",
        sessionId,
        dispatchId,
        parentId: parentDispatchId ?? null,
        role: roleName,
        tier: role.tier,
        tokensIn: 0,
        tokensOut: 0,
        durationMs: Date.now() - startedAt,
        status: "fail",
      });
      await recordDispatchTerminal(budget, {
        dispatchId,
        parentDispatchId,
        roleName,
        tier: role.tier,
        startedAtIso,
        usage: { input: 0, output: 0, cacheRead: 0 },
        status: "fail",
      });
      await applyBudgetAfterDispatch(budget, {
        roleName,
        dispatchId,
        subtaskId,
        outputOk: false,
        breadcrumbPath: "",
      });
      return failureOutput("TIMEOUT", "timeout awaiting agent");
    }
    if (raced.kind === "cancelled") {
      logParadius(cwd, {
        event: "mcp.dispatch.end",
        sessionId,
        dispatchId,
        parentId: parentDispatchId ?? null,
        role: roleName,
        tier: role.tier,
        tokensIn: 0,
        tokensOut: 0,
        durationMs: Date.now() - startedAt,
        status: "fail",
      });
      await recordDispatchTerminal(budget, {
        dispatchId,
        parentDispatchId,
        roleName,
        tier: role.tier,
        startedAtIso,
        usage: { input: 0, output: 0, cacheRead: 0 },
        status: "fail",
      });
      await applyBudgetAfterDispatch(budget, {
        roleName,
        dispatchId,
        subtaskId,
        outputOk: false,
        breadcrumbPath: "",
      });
      return failureOutput("CANCELLED", "readonly role violated by edit/write/shell tool_call");
    }
    if (raced.kind === "error") {
      logParadius(cwd, {
        event: "mcp.dispatch.end",
        sessionId,
        dispatchId,
        parentId: parentDispatchId ?? null,
        role: roleName,
        tier: role.tier,
        tokensIn: 0,
        tokensOut: 0,
        durationMs: Date.now() - startedAt,
        status: "fail",
      });
      await recordDispatchTerminal(budget, {
        dispatchId,
        parentDispatchId,
        roleName,
        tier: role.tier,
        startedAtIso,
        usage: { input: 0, output: 0, cacheRead: 0 },
        status: "fail",
      });
      await applyBudgetAfterDispatch(budget, {
        roleName,
        dispatchId,
        subtaskId,
        outputOk: false,
        breadcrumbPath: "",
      });
      return failureOutput("UNKNOWN", raced.message);
    }
    const durationMs = Date.now() - startedAt;
    const usage = accumulator.usage ?? { input: 0, output: 0, cacheRead: 0 };
    logParadius(cwd, {
      event: "mcp.dispatch.end",
      sessionId,
      dispatchId,
      parentId: parentDispatchId ?? null,
      role: roleName,
      tier: role.tier,
      tokensIn: usage.input,
      tokensOut: usage.output,
      durationMs,
      status: "ok",
    });
    await budget.increment(roleName, usage);
    await recordDispatchTerminal(budget, {
      dispatchId,
      parentDispatchId,
      roleName,
      tier: role.tier,
      startedAtIso,
      usage,
      status: "ok",
    });
    const stopReason = accumulator.stopReason ?? "success";
    const parsedDecisions = tryParseDecisionsFromAssistantText(accumulator.text);
    const parsedPlan = tryParsePlanFromAssistantText(accumulator.text);
    const writeBc = writeBreadcrumbFn ?? writeBreadcrumb;
    const breadcrumb_path = await writeBc({
      sessionDir: sDir,
      role: roleName,
      taskAbbrev,
      acpSessionId: accumulator.sessionId ?? "",
      model: resolveModelId(role.model),
      modeId: enforcement.modeId,
      durationMs,
      usage,
      toolCalls: accumulator.toolCalls,
      stopReason,
      ...(subtaskId ? { subtaskId } : {}),
      ...(parsedDecisions ? { decisions: parsedDecisions } : {}),
    });
    await applyBudgetAfterDispatch(budget, {
      roleName,
      dispatchId,
      subtaskId,
      outputOk: true,
      plan: parsedPlan,
      decisions: parsedDecisions,
      breadcrumbPath: breadcrumb_path,
    });
    return {
      ok: true,
      result: accumulator.text,
      session_id: accumulator.sessionId ?? "",
      duration_ms: durationMs,
      usage,
      tool_calls: accumulator.toolCalls,
      breadcrumb_path,
      ...(parsedPlan ? { plan: parsedPlan } : {}),
      ...(parsedDecisions ? { decisions: parsedDecisions } : {}),
    };
  } finally {
    timeout.cancel();
    client.kill();
    if (ownedLogger) await logger.close().catch(() => {});
  }
}
