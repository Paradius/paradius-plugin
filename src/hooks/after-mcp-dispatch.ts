import { readFile } from "node:fs/promises";
import { type BudgetState, BudgetStateSchema, getBudgetPath } from "../config/budget.js";
import { InvalidRoleError, resolveDispatchRoleConfigForCwd } from "../config/roles/index.js";
import type { DispatchOutput } from "../dispatcher/types.js";
import { resolveHookCwd } from "../lib/hook-cwd.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog } from "../lib/logger.js";
import { estimateTokens } from "../lib/token-estimate.js";
import { McpDispatchStdinSchema } from "./hook-schemas.js";

const HOOK = "after-mcp-dispatch";

const RESULT_TOKEN_BUDGET = {
  coordinator: 2000,
  executor: 2000,
} as const;

function tokenTotal(bud: BudgetState | null): number {
  if (!bud) return 0;
  const { input, output, cacheRead } = bud.tokens_accumulated;
  return input + output + cacheRead;
}

async function readBudget(path: string): Promise<BudgetState | null> {
  try {
    const parsed = BudgetStateSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function applyResultTokenCap(
  resultText: string,
  tier: keyof typeof RESULT_TOKEN_BUDGET,
):
  | { kind: "ok"; text: string }
  | { kind: "warn"; text: string; elidedTokens: number }
  | { kind: "fail"; estTokens: number; ceiling: number } {
  const budget = RESULT_TOKEN_BUDGET[tier];
  const est = estimateTokens(resultText);
  const hardFailCeil = budget * 1.5;
  if (est > hardFailCeil) {
    return { kind: "fail", estTokens: est, ceiling: hardFailCeil };
  }
  if (est <= budget) {
    return { kind: "ok", text: resultText };
  }
  const maxChars = budget * 4;
  const truncated = resultText.slice(0, maxChars);
  const elidedTokens = Math.max(0, est - estimateTokens(truncated));
  return {
    kind: "warn",
    text: `${truncated}\n\n[TRUNCATED_BY_PARADIUS: ${elidedTokens} tokens elided]`,
    elidedTokens,
  };
}

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const input = McpDispatchStdinSchema.parse(raw);
    if (!input.tool_output) {
      emit({});
      return;
    }
    const { cwd } = await resolveHookCwd(raw);
    const role = input.tool_input?.role ?? "unknown";
    let parsed: DispatchOutput | null = null;
    try {
      parsed = JSON.parse(input.tool_output) as DispatchOutput;
    } catch {
      emit({});
      return;
    }

    let tier: keyof typeof RESULT_TOKEN_BUDGET = "executor";
    try {
      tier = (await resolveDispatchRoleConfigForCwd(role, cwd, process.env)).tier;
    } catch (err) {
      if (!(err instanceof InvalidRoleError)) throw err;
    }

    const cap = applyResultTokenCap(parsed.result ?? "", tier);
    if (cap.kind === "fail") {
      await appendLog(HOOK, cwd, {
        role,
        decision: "token-cap-fail",
        est_tokens: cap.estTokens,
        ceiling: cap.ceiling,
        tier,
      });
      emit({
        permission: "deny",
        user_message: `Paradius: MCP result exceeds token budget (~${cap.estTokens} est. tokens; max ~${Math.floor(cap.ceiling)}).`,
        agent_message:
          "Paradius blocked returning this dispatch result: estimated tokens exceed the nested output cap. Narrow the task or split work.",
      });
      return;
    }

    let outgoingOutput = input.tool_output;
    if (cap.kind === "warn") {
      const next: DispatchOutput = { ...parsed, result: cap.text };
      outgoingOutput = JSON.stringify(next);
      await appendLog(HOOK, cwd, {
        role,
        decision: "token-cap-warn",
        elided_tokens: cap.elidedTokens,
        tier,
      });
    }

    const sessionId = process.env.PARADIUS_SESSION_ID ?? "unknown";
    const bud = await readBudget(getBudgetPath(cwd, sessionId));
    const used = bud?.dispatches_count ?? 0;
    const capDisp = bud?.caps.max_dispatches_session ?? 0;
    const tokens = tokenTotal(bud);
    const tokenCap = bud?.caps.max_tokens_warning ?? 0;

    const nextParsed = JSON.parse(outgoingOutput) as DispatchOutput;
    const durationS = (nextParsed.duration_ms / 1000).toFixed(1);
    const errPart = nextParsed.error ? ` error=${nextParsed.error.code}` : "";
    const lines = [
      "[PARADIUS_STATUS]",
      `dispatched=${role} duration=${durationS}s tokens=${nextParsed.usage.input}in/${nextParsed.usage.output}out`,
      `budget=${used}/${capDisp} dispatches, ~${Math.round(tokens / 1000)}K/${Math.round(tokenCap / 1000)}K tokens`,
      `last_breadcrumb=${nextParsed.breadcrumb_path}`,
      `ok=${nextParsed.ok}${errPart}`,
      "[/PARADIUS_STATUS]",
    ].join("\n");

    await appendLog(HOOK, cwd, {
      role,
      ok: nextParsed.ok,
      duration_ms: nextParsed.duration_ms,
      usage: nextParsed.usage,
      token_cap: cap.kind,
    });
    emit({
      tool_output: outgoingOutput,
      additional_context: lines,
    });
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
