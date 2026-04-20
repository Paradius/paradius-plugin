import { Budget, getBudgetPath } from "../config/budget.js";
import { InvalidRoleError, resolveDispatchRoleConfigForCwd } from "../config/roles/index.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { resolveModelId } from "../config/workspace/models.js";
import { isConfirmedWithinTtl } from "../lib/askq-gate.js";
import { isBypassed } from "../lib/bypass-state.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { classifyIntent } from "../lib/intent-classify.js";
import { appendLog } from "../lib/logger.js";
import { nestedOpusDenyForModelId } from "../lib/nested-opus-guard.js";
import { resolveSessionId } from "../lib/session-state.js";
import { McpDispatchStdinSchema } from "./hook-schemas.js";

const HOOK = "before-mcp-dispatch";
const ASKQ_TTL_MS = 60_000;

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const cwd = process.env.PARADIUS_CWD ?? process.cwd();
    const sessionId = resolveSessionId(process.env);
    if (await isBypassed(cwd, sessionId)) {
      await appendLog(HOOK, cwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }
    const input = McpDispatchStdinSchema.parse(raw);
    const toolInput = input.tool_input as { role?: string; task?: string } | undefined;
    const { role, task } = toolInput ?? {};

    if (!role || !task) {
      emit({
        permission: "deny",
        user_message: "Paradius: paradius_dispatch requires { role, task }.",
      });
      return;
    }

    let resolved: RoleConfig;
    try {
      resolved = await resolveDispatchRoleConfigForCwd(role, cwd, process.env);
    } catch (err) {
      if (err instanceof InvalidRoleError) {
        emit({
          permission: "deny",
          user_message: `Paradius: unknown or removed role '${role}'.`,
          agent_message: err.message,
        });
        return;
      }
      throw err;
    }

    const isNested = Boolean(process.env.PARADIUS_PARENT_DISPATCH_ID?.trim());
    const modelId = resolveModelId(resolved.model);
    const opusDeny = isNested ? nestedOpusDenyForModelId(modelId) : null;
    if (opusDeny) {
      const reason = opusDeny;
      await appendLog(HOOK, cwd, { role, task, deny: "NO_OPUS_NESTED", reason });
      emit({
        permission: "deny",
        user_message: `Paradius: ${reason}`,
        agent_message: reason,
      });
      return;
    }

    const budgetPath = getBudgetPath(cwd, sessionId);
    const budget = new Budget(budgetPath, {
      sessionId,
    });
    const check = await budget.check(role);
    if (!check.ok) {
      await appendLog(HOOK, cwd, { role, task, deny: "BUDGET_EXCEEDED", reason: check.reason });
      emit({
        permission: "deny",
        user_message: `Paradius: dispatch budget exceeded (${check.reason}).`,
        agent_message: `Budget denied: ${check.reason}. Main must stop dispatching in this session.`,
      });
      return;
    }

    const intent = classifyIntent(resolved.default_intent, task);
    if (intent === "read") {
      await appendLog(HOOK, cwd, { role, task, intent, decision: "allow-read" });
      emit({ permission: "allow" });
      return;
    }

    const mode = process.env.PARADIUS_GATE_MODE === "state" ? "state" : "ask";
    if (mode === "ask") {
      await appendLog(HOOK, cwd, { role, task, intent, decision: "ask" });
      emit({
        permission: "ask",
        user_message: `Paradius: dispatch '${role}' for: ${task.slice(0, 120)}${task.length > 120 ? "…" : ""}. Approve?`,
      });
      return;
    }

    const confirmed = await isConfirmedWithinTtl(
      `${cwd}/.cursor-session/askq-state.json`,
      ASKQ_TTL_MS,
    );
    if (confirmed) {
      await appendLog(HOOK, cwd, { role, task, intent, decision: "allow-state" });
      emit({ permission: "allow" });
    } else {
      await appendLog(HOOK, cwd, { role, task, intent, decision: "deny-no-state" });
      emit({
        permission: "deny",
        user_message:
          "Paradius: modify-intent dispatch requires recent user confirmation. Use AskQuestion, record ack to .cursor-session/askq-state.json, retry within 60 s.",
      });
    }
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
