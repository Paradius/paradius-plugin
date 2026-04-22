import { getBudgetPath } from "../config/budget.js";
import type { Budget } from "../config/budget.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { resolveRoleModelId } from "../config/workspace/models.js";
import { type BreadcrumbInput, writeBreadcrumb } from "../lib/breadcrumb.js";
import { applyDispatchTerminal } from "../lib/dispatch-terminal.js";
import { extractBreadcrumbSections } from "../lib/extract-breadcrumb-sections.js";
import { type Logger, logParadius } from "../lib/logger.js";
import { dispatchHeartbeatDir, writeDispatchHeartbeat } from "./dispatch-heartbeat.js";
import { failureOutput } from "./dispatch-output.js";
import { buildCliFailure } from "./enrich-failure.js";
import { createStreamAccumulator } from "./events.js";
import { logDecisionsParseFailed } from "./extract-plan-telemetry.js";
import { parseDecisionsFromAssistantText, tryParsePlanFromAssistantText } from "./extract-plan.js";
import type { Enforcement } from "./permissions.js";
import { type PrintClient, PrintRemoteError } from "./print-client.js";
import { type PrintStreamEvent, toolCallKind } from "./print-types.js";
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
  /** Full dispatch task text (breadcrumb `task_full`, truncated in writer). */
  taskFull?: string;
  cwd: string;
  sessionId: string;
  /** When set, updates `active_plan.subtasks[id]` after the dispatch completes. */
  subtaskId?: string;
  /** Alias or literal slug to use instead of the role's declared model. */
  modelOverride?: string;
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
    taskFull,
    cwd,
    sessionId,
    subtaskId,
    modelOverride,
    writeBreadcrumbFn,
  } = opts;
  const budgetPath = getBudgetPath(cwd, sessionId);
  const modelId = resolveRoleModelId(roleName, role.model, {
    workspaceCwd: cwd,
    ...(modelOverride !== undefined ? { modelOverride } : {}),
  });
  const timeout = deferredTimeout(timeoutMs);
  const cancelGate = deferredCancel();
  let reservationSettled = false;
  let hbInterval: ReturnType<typeof setInterval> | undefined;
  let milestoneInterval: ReturnType<typeof setInterval> | undefined;
  try {
    const hbDir = dispatchHeartbeatDir(sDir, dispatchId);
    let lastTool: string | null = null;
    let lastSnippet = "";
    const { accumulator, handleEvent } = createStreamAccumulator({
      readonly: enforcement.readonly,
    });
    let hbWriteChain: Promise<void> = Promise.resolve();
    const enqueueHeartbeat = (): void => {
      hbWriteChain = hbWriteChain
        .then(() =>
          writeDispatchHeartbeat(hbDir, {
            dispatch_id: dispatchId,
            role: roleName,
            elapsed_ms: Date.now() - startedAt,
            tool_calls_so_far: accumulator.toolCalls,
            last_tool: lastTool,
            last_snippet: lastSnippet,
            updated_at: new Date().toISOString(),
          }),
        )
        .catch(() => {});
    };
    hbInterval = setInterval(() => {
      enqueueHeartbeat();
    }, 30_000);
    milestoneInterval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      process.stderr.write(
        `[paradius] dispatch ${dispatchId} role=${roleName} elapsed=${elapsedSec}s tools=${accumulator.toolCalls}\n`,
      );
    }, 60_000);
    let cancelledByUs = false;
    const onEvt = (evt: PrintStreamEvent) => {
      lastSnippet = JSON.stringify(evt);
      if (evt.type === "tool_call" && evt.subtype === "started") {
        lastTool = toolCallKind(evt);
      }
      const { cancelRequested } = handleEvent(evt);
      enqueueHeartbeat();
      if (cancelRequested && !cancelledByUs) {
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
    const terminateFailure = async (): Promise<
      | {
          ok: true;
          durationMs: number;
        }
      | {
          ok: false;
          code: "BUDGET_DESYNC";
          message: string;
          durationMs: number;
        }
    > => {
      const durationMs = Date.now() - startedAt;
      await logParadius(cwd, {
        event: "mcp.dispatch.end",
        sessionId,
        dispatchId,
        parentId: parentDispatchId ?? null,
        role: roleName,
        tier: role.tier,
        tokensIn: 0,
        tokensOut: 0,
        durationMs,
        status: "fail",
      });
      const endedAt = new Date().toISOString();
      const term = await applyDispatchTerminal(budgetPath, sessionId, {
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
      if (!term.ok) {
        return { ok: false, code: term.code, message: term.message, durationMs };
      }
      return { ok: true, durationMs };
    };

    if (raced.kind === "timeout") {
      client.kill();
      const term = await terminateFailure();
      if (!term.ok) return failureOutput(term.code, term.message, { duration_ms: term.durationMs });
      return failureOutput("TIMEOUT", "timeout awaiting agent", {
        duration_ms: term.durationMs,
      });
    }
    if (raced.kind === "cancelled") {
      const term = await terminateFailure();
      if (!term.ok) return failureOutput(term.code, term.message, { duration_ms: term.durationMs });
      return failureOutput("CANCELLED", "readonly role violated by edit/write/shell tool_call", {
        duration_ms: term.durationMs,
      });
    }
    if (raced.kind === "error") {
      const term = await terminateFailure();
      if (!term.ok) return failureOutput(term.code, term.message, { duration_ms: term.durationMs });
      const pe = raced.cause instanceof PrintRemoteError ? raced.cause : undefined;
      const enriched = buildCliFailure(raced.cause, raced.message, pe);
      return failureOutput(enriched.code, enriched.message, {
        duration_ms: term.durationMs,
        error: {
          code: enriched.code,
          message: enriched.message,
          ...(enriched.stdoutTail.length > 0 ? { non_json_stdout_tail: enriched.stdoutTail } : {}),
          ...(enriched.stderrTail.length > 0 ? { stderr_tail: enriched.stderrTail } : {}),
          ...(enriched.hint ? { hint: enriched.hint } : {}),
          ...(enriched.recovery ? { recovery: enriched.recovery } : {}),
        },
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
    let breadcrumbExtra: Pick<
      BreadcrumbInput,
      "outcome" | "findings" | "filesModified" | "testStatus" | "followUps"
    > = {};
    try {
      const outcome: "ok" | "partial" = stopReason === "success" ? "ok" : "partial";
      const sections = extractBreadcrumbSections(accumulator.text);
      breadcrumbExtra = {
        outcome,
        ...(sections.findings !== undefined && sections.findings.length > 0
          ? { findings: sections.findings }
          : {}),
        ...(sections.filesChanged !== undefined && sections.filesChanged.length > 0
          ? { filesModified: sections.filesChanged }
          : {}),
        ...(sections.testStatus !== undefined && sections.testStatus.trim().length > 0
          ? { testStatus: sections.testStatus.trim() }
          : {}),
        ...(sections.followUps !== undefined && sections.followUps.length > 0
          ? { followUps: sections.followUps }
          : {}),
      };
    } catch {
      breadcrumbExtra = {};
    }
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
      ...(typeof taskFull === "string" && taskFull.length > 0 ? { taskFull } : {}),
      ...breadcrumbExtra,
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
    if (hbInterval !== undefined) clearInterval(hbInterval);
    if (milestoneInterval !== undefined) clearInterval(milestoneInterval);
    timeout.cancel();
    client.kill();
    if (!reservationSettled) {
      await budget.cancel(dispatchId).catch(() => {});
    }
    if (ownedLogger) await logger.close().catch(() => {});
  }
}
