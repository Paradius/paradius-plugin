import { readFile } from "node:fs/promises";
import { type BudgetState, BudgetStateSchema } from "../config/budget.js";
import type { DispatchOutput } from "../dispatcher/types.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog } from "../lib/logger.js";

const HOOK = "after-mcp-dispatch";

interface Envelope {
  tool_name?: string;
  tool_input?: { role?: string; task?: string };
  tool_output?: string;
}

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

async function main(): Promise<void> {
  try {
    const input = await readStdinJson<Envelope>();
    if (!input.tool_output) {
      emit({});
      return;
    }
    const cwd = process.env.PARADIUS_CWD ?? process.cwd();
    const role = input.tool_input?.role ?? "unknown";
    let parsed: DispatchOutput | null = null;
    try {
      parsed = JSON.parse(input.tool_output) as DispatchOutput;
    } catch {
      emit({});
      return;
    }

    const bud = await readBudget(`${cwd}/.cursor-session/budget.json`);
    const used = bud?.dispatches_count ?? 0;
    const cap = bud?.caps.max_dispatches_session ?? 0;
    const tokens = tokenTotal(bud);
    const tokenCap = bud?.caps.max_tokens_warning ?? 0;

    const durationS = (parsed.duration_ms / 1000).toFixed(1);
    const errPart = parsed.error ? ` error=${parsed.error.code}` : "";
    const lines = [
      "[PARADIUS_STATUS]",
      `dispatched=${role} duration=${durationS}s tokens=${parsed.usage.input}in/${parsed.usage.output}out`,
      `budget=${used}/${cap} dispatches, ~${Math.round(tokens / 1000)}K/${Math.round(tokenCap / 1000)}K tokens`,
      `last_breadcrumb=${parsed.breadcrumb_path}`,
      `ok=${parsed.ok}${errPart}`,
      "[/PARADIUS_STATUS]",
    ].join("\n");

    await appendLog(HOOK, cwd, {
      role,
      ok: parsed.ok,
      duration_ms: parsed.duration_ms,
      usage: parsed.usage,
    });
    emit({ additional_context: lines });
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
