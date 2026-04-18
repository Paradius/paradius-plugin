import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Budget } from "../config/budget.js";
import { detectProfile } from "../config/workspace/profiles.js";
import { syncDocs } from "../lib/docs-sync.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { appendLog } from "../lib/logger.js";

const HOOK = "session-start";
const PLUGIN_VERSION = "2.0.0-alpha.0";

interface StdinShape {
  session_id?: string;
  cwd?: string;
}

async function main(): Promise<void> {
  try {
    const input = await readStdinJson<StdinShape>();
    const cwd = process.env.PARADIUS_CWD ?? input.cwd ?? process.cwd();
    const sessionId =
      input.session_id ?? process.env.PARADIUS_SESSION_ID ?? `sess-${Date.now().toString(36)}`;
    const detection = await detectProfile(cwd, process.env);

    const budgetPath = `${cwd}/.cursor-session/budget.json`;
    const budget = new Budget(budgetPath, { sessionId });
    const summary = await budget.summary();
    const tokensK = Math.round(summary.tokens / 1000);
    const tokensCapK = Math.round(summary.tokensCap / 1000);
    const warn = summary.warning ? " WARN" : "";

    const pluginRoot = fileURLToPath(new URL("../..", import.meta.url));
    const docsDestDir = join(cwd, ".cursor/docs/paradius");
    const docsLockFile = join(cwd, ".cursor-session/docs-sync.lock");
    const docsSourceDir = join(pluginRoot, "assets/docs/paradius");

    let docsSyncPayload: Record<string, unknown> | undefined;
    let docsSyncError: string | undefined;
    let docsContextLine: string | undefined;
    try {
      const docsResult = await syncDocs({
        sourceDir: docsSourceDir,
        destDir: docsDestDir,
        lockFile: docsLockFile,
      });
      docsSyncPayload = {
        added: docsResult.added.length,
        updated: docsResult.updated.length,
        removed: docsResult.removed.length,
        unchanged: docsResult.unchanged,
        skipped: docsResult.skipped.length,
        durationMs: docsResult.durationMs,
      };
      const hadActivity =
        docsResult.added.length > 0 ||
        docsResult.updated.length > 0 ||
        docsResult.removed.length > 0 ||
        docsResult.skipped.length > 0;
      if (hadActivity) {
        docsContextLine = `docs: +${String(docsResult.added.length)}/~${String(docsResult.updated.length)}/-${String(docsResult.removed.length)} (skipped=${String(docsResult.skipped.length)})`;
      }
    } catch (err) {
      docsSyncError = err instanceof Error ? err.message : String(err);
    }

    const contextLines = [
      "[PARADIUS_ACTIVE]",
      `profile=${detection.profile}`,
      `budget: ${summary.used}/${summary.cap} dispatches, ~${tokensK}K/${tokensCapK}K tokens${warn}`,
      `version=${PLUGIN_VERSION}`,
    ];
    if (docsContextLine) contextLines.push(docsContextLine);
    contextLines.push("dispatcher=mcp_paradius_dispatch", "[/PARADIUS_ACTIVE]");

    const out = {
      env: {
        ACTIVE_PROFILE: detection.profile,
        PARADIUS_SESSION_ID: sessionId,
        PARADIUS_PLUGIN_VERSION: PLUGIN_VERSION,
        PARADIUS_BUDGET_PATH: budgetPath,
        PARADIUS_DOCS_PATH: docsDestDir,
      },
      additional_context: contextLines.join("\n"),
    };
    await appendLog(HOOK, cwd, {
      sessionId,
      profile: detection.profile,
      profileSource: detection.source,
      budget: summary,
      ...(docsSyncPayload ? { docsSync: docsSyncPayload } : {}),
      ...(docsSyncError ? { docsSyncError } : {}),
    });
    emit(out);
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
