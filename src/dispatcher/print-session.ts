import { getBudgetPath } from "../config/budget.js";
import type { Budget } from "../config/budget.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { resolveModelId } from "../config/workspace/models.js";
import { type BreadcrumbInput, writeBreadcrumb } from "../lib/breadcrumb.js";
import { applyDispatchTerminal } from "../lib/dispatch-terminal.js";
import { type Logger, logParadius } from "../lib/logger.js";
import { failureOutput } from "./dispatch-output.js";
import { createStreamAccumulator } from "./events.js";
import { logDecisionsParseFailed } from "./extract-plan-telemetry.js";
import { parseDecisionsFromAssistantText, tryParsePlanFromAssistantText } from "./extract-plan.js";
import type { Enforcement } from "./permissions.js";
import { type PrintClient, PrintRemoteError } from "./print-client.js";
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
  const budgetPath = getBudgetPath(cwd, sessionId);
  const modelId = resolveModelId(role.model);
  const timeout = deferredTimeout(timeoutMs);
  const cancelGate = deferredCancel();
  let reservationSettled = false;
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
        model: modelId,
        mode: enforcement.modeId === "agent" ? undefined : enforcement.modeId,
      })
      .then(() => ({ kind: "ok" as const }))
      .catch((err: unknown) => ({
        kind: "error" as const,
        message: err instanceof Error ? err.message : String(err),
        cause: err,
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
      await logParadius(cwd, {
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
      const endedAt = new Date().toISOString();
      const termTimeout = await applyDispatchTerminal(budgetPath, sessionId, {
        dispatch: {
          id: dispatchId,
          parent_id: parentDispatchId,
          role: roleName,
          tier: role.tier,
          tokens_in: 0,
          tokens_out: 0,
          started_at: startedAtIso,
          ended_at: endedAt,
          status: "fail",
        },
        roleName,
        dispatchId,
        outputOk: false,
        subtaskId,
        plan: null,
        breadcrumbPath: "",
        model: modelId,
      });
      if (!termTimeout.ok) {
        return failureOutput(termTimeout.code, termTimeout.message);
      }
      return failureOutput("TIMEOUT", "timeout awaiting agent");
    }
    if (raced.kind === "cancelled") {
      await logParadius(cwd, {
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
      const endedAt = new Date().toISOString();
      const termCancel = await applyDispatchTerminal(budgetPath, sessionId, {
        dispatch: {
          id: dispatchId,
          parent_id: parentDispatchId,
          role: roleName,
          tier: role.tier,
          tokens_in: 0,
          tokens_out: 0,
          started_at: startedAtIso,
          ended_at: endedAt,
          status: "fail",
        },
        roleName,
        dispatchId,
        outputOk: false,
        subtaskId,
        plan: null,
        breadcrumbPath: "",
        model: modelId,
      });
      if (!termCancel.ok) {
        return failureOutput(termCancel.code, termCancel.message);
      }
      return failureOutput("CANCELLED", "readonly role violated by edit/write/shell tool_call");
    }
    if (raced.kind === "error") {
      await logParadius(cwd, {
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
      const endedAt = new Date().toISOString();
      const termErr = await applyDispatchTerminal(budgetPath, sessionId, {
        dispatch: {
          id: dispatchId,
          parent_id: parentDispatchId,
          role: roleName,
          tier: role.tier,
          tokens_in: 0,
          tokens_out: 0,
          started_at: startedAtIso,
          ended_at: endedAt,
          status: "fail",
        },
        roleName,
        dispatchId,
        outputOk: false,
        subtaskId,
        plan: null,
        breadcrumbPath: "",
        model: modelId,
      });
      if (!termErr.ok) {
        return failureOutput(termErr.code, termErr.message);
      }
      const pe = raced.cause instanceof PrintRemoteError ? raced.cause : null;
      const tail = pe?.nonJsonTail?.filter((l) => l.length > 0);
      return failureOutput("UNKNOWN", raced.message, {
        ...(tail?.length
          ? { error: { code: "UNKNOWN", message: raced.message, non_json_stdout_tail: tail } }
          : {}),
      });
    }
    const durationMs = Date.now() - startedAt;
    const usage = accumulator.usage ?? { input: 0, output: 0, cacheRead: 0 };
    await logParadius(cwd, {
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
    await budget.commit(dispatchId, roleName, usage);
    reservationSettled = true;
    const stopReason = accumulator.stopReason ?? "success";
    const decisionsMeta = parseDecisionsFromAssistantText(accumulator.text);
    const parsedDecisions = decisionsMeta.decisions;
    if (decisionsMeta.parseFailed) {
      logDecisionsParseFailed(cwd, {
        sessionId,
        dispatchId,
        fence: decisionsMeta.pickedFence === "none" ? "json" : decisionsMeta.pickedFence,
        reason: "unparseable_or_empty_decisions",
      });
    }
    const parsedPlan = tryParsePlanFromAssistantText(accumulator.text);
    const writeBc = writeBreadcrumbFn ?? writeBreadcrumb;
    const breadcrumb_path = await writeBc({
      sessionDir: sDir,
      role: roleName,
      taskAbbrev,
      acpSessionId: accumulator.sessionId ?? "",
      model: modelId,
      modeId: enforcement.modeId,
      durationMs,
      usage,
      toolCalls: accumulator.toolCalls,
      stopReason,
      ...(subtaskId ? { subtaskId } : {}),
      ...(parsedDecisions ? { decisions: parsedDecisions } : {}),
    });
    const endedAt = new Date().toISOString();
    const termOk = await applyDispatchTerminal(budgetPath, sessionId, {
      dispatch: {
        id: dispatchId,
        parent_id: parentDispatchId,
        role: roleName,
        tier: role.tier,
        tokens_in: usage.input,
        tokens_out: usage.output,
        started_at: startedAtIso,
        ended_at: endedAt,
        status: "ok",
      },
      roleName,
      dispatchId,
      outputOk: true,
      subtaskId,
      plan: parsedPlan ?? null,
      decisions: parsedDecisions,
      breadcrumbPath: breadcrumb_path,
      model: modelId,
    });
    if (!termOk.ok) {
      return failureOutput(termOk.code, termOk.message, {
        result: accumulator.text,
        session_id: accumulator.sessionId ?? "",
        duration_ms: durationMs,
        usage,
        tool_calls: accumulator.toolCalls,
        breadcrumb_path,
        ...(parsedPlan ? { plan: parsedPlan } : {}),
        ...(parsedDecisions ? { decisions: parsedDecisions } : {}),
      });
    }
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
    if (!reservationSettled) {
      await budget.cancel(dispatchId).catch(() => {});
    }
    if (ownedLogger) await logger.close().catch(() => {});
  }
}
