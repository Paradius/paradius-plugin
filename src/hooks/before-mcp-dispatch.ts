import { Budget, getBudgetPath } from "../config/budget.js";
import { InvalidRoleError, resolveDispatchRoleConfigForCwd } from "../config/roles/index.js";
import type { RoleConfig } from "../config/roles/schema.js";
import { resolveModelId } from "../config/workspace/models.js";
import { isConfirmedWithinTtl } from "../lib/askq-gate.js";
import { isBypassed } from "../lib/bypass-state.js";
import { isParadiusDebug } from "../lib/debug-flag.js";
import { extractDispatchArgs } from "../lib/dispatch-args.js";
import { resolveHookCwd } from "../lib/hook-cwd.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { classifyIntent } from "../lib/intent-classify.js";
import { appendLog } from "../lib/logger.js";
import { nestedOpusDenyForModelId } from "../lib/nested-opus-guard.js";
import { resolveToolSessionId } from "../lib/session-state.js";
const HOOK = "before-mcp-dispatch";
const ASKQ_TTL_MS = 60_000;

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const { cwd } = await resolveHookCwd(raw);
    const sessionId = await resolveToolSessionId(process.env, {}, cwd);
    if (await isBypassed(cwd, sessionId)) {
      await appendLog(HOOK, cwd, { bypass: true, session_id: sessionId });
      emit({ permission: "allow" });
      return;
    }

    const { role, task, routingAck, shape } = extractDispatchArgs(raw);
    const stdinKeys =
      raw && typeof raw === "object" ? Object.keys(raw as Record<string, unknown>) : [];
    const rawToolInput =
      raw && typeof raw === "object" ? (raw as Record<string, unknown>).tool_input : undefined;
    const toolInputType = rawToolInput === null ? "null" : typeof rawToolInput;
    await appendLog(HOOK, cwd, {
      session_id: sessionId,
      stdin_shape: shape,
      // Forensic fields only when shape is unknown (Cursor sent an unrecognized
      // envelope) or PARADIUS_DEBUG=1 asks for the forensic log. tool_input_type
      // stays because Cursor has already switched encodings twice (object →
      // string), so knowing the current wire form is cheap and future-proof.
      ...(shape === "unknown" || isParadiusDebug()
        ? { stdin_keys: stdinKeys, tool_input_type: toolInputType }
        : {}),
    });

    if (!role || !task) {
      emit({
        permission: "deny",
        user_message: "Paradius: paradius_dispatch requires { role, task }.",
        agent_message: `stdin_shape=${shape}; observed keys=[${stdinKeys.join(",")}].`,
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
    const modelId = resolveModelId(resolved.model, cwd);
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

    // Routing gate: executor-tier modify dispatches must attest that the
    // `orchestrator` skill produced the routing decision. Coordinator-tier
    // dispatches are skipped: coordinators ARE the routing decision. The
    // attestation is a main-chat contract (not cryptographic) — the hook
    // enforces the presence of a non-empty `routing_ack` so a dispatch that
    // skipped orchestrator becomes visibly invalid instead of silently
    // completing. Accepted shapes are documented on the dispatch input schema.
    const enforceRoutingAck = process.env.PARADIUS_ROUTING_GATE !== "off";
    if (resolved.tier === "executor" && enforceRoutingAck) {
      const ack = routingAck?.trim();
      if (!ack) {
        await appendLog(HOOK, cwd, {
          role,
          task,
          intent,
          tier: resolved.tier,
          decision: "deny-no-routing-ack",
        });
        emit({
          permission: "deny",
          user_message:
            'Paradius: executor dispatches require `routing_ack`. Invoke the `orchestrator` skill first, then re-dispatch with `routing_ack: "orchestrator:<one-line plan summary>"` (or `"fast-exit:<reason>"` / `"bypass:<reason>"`).',
          agent_message: `routing gate: tier=executor role=${role} requires routing_ack. Main chat must go through the orchestrator skill.`,
        });
        return;
      }
      if (ack.toLowerCase().startsWith("bypass:")) {
        await appendLog(HOOK, cwd, {
          role,
          task,
          intent,
          tier: resolved.tier,
          decision: "warn-routing-bypass",
          routing_ack: ack,
        });
      }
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
