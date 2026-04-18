import type { Budget } from "../config/budget.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { resolveModelId } from "../config/workspace/models.js";
import { writeBreadcrumb } from "../lib/breadcrumb.js";
import type { Logger } from "../lib/logger.js";
import { failureOutput } from "./dispatch-output.js";
import { createStreamAccumulator } from "./events.js";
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
  timeoutMs: number;
  taskAbbrev: string;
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
    timeoutMs,
    taskAbbrev,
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
      return failureOutput("TIMEOUT", "timeout awaiting agent");
    }
    if (raced.kind === "cancelled") {
      return failureOutput("CANCELLED", "readonly role violated by edit/write/shell tool_call");
    }
    if (raced.kind === "error") return failureOutput("UNKNOWN", raced.message);
    const durationMs = Date.now() - startedAt;
    const usage = accumulator.usage ?? { input: 0, output: 0, cacheRead: 0 };
    await budget.increment(roleName, usage);
    const stopReason = accumulator.stopReason ?? "success";
    const breadcrumb_path = await writeBreadcrumb({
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
    });
    return {
      ok: true,
      result: accumulator.text,
      session_id: accumulator.sessionId ?? "",
      duration_ms: durationMs,
      usage,
      tool_calls: accumulator.toolCalls,
      breadcrumb_path,
    };
  } finally {
    timeout.cancel();
    client.kill();
    if (ownedLogger) await logger.close().catch(() => {});
  }
}
