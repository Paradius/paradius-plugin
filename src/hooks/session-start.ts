import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath, migrateLegacyBudgetIfNeeded } from "../config/budget.js";
import { detectCapabilities } from "../config/workspace/capabilities.js";
import { detectProfile } from "../config/workspace/profiles.js";
import { purgeOld } from "../lib/attachment-store.js";
import { diskSweep } from "../lib/disk-sweep.js";
import { syncDocs } from "../lib/docs-sync.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { readInstallState } from "../lib/install-state.js";
import { appendLog } from "../lib/logger.js";
import { effectivePreCompletionCommand } from "../lib/pre-completion-config.js";
import { loadRules } from "../lib/rule-loader.js";
import { isValidSessionId } from "../lib/session-id.js";
import { detectIncompleteSessions } from "../lib/session-reconstruction.js";
import { renderIncompleteBlock } from "../lib/session-start-render.js";
import { warnIfSessionIdShared } from "../lib/session-state.js";
import { renderInstallStatusLine } from "./install-status-render.js";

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
    const capabilities = await detectCapabilities(cwd);

    await migrateLegacyBudgetIfNeeded(cwd, sessionId);
    if (isValidSessionId(sessionId)) {
      await warnIfSessionIdShared(sessionId, cwd, { selfPid: process.pid });
    }
    const budgetPath = getBudgetPath(cwd, sessionId);
    const budget = new Budget(budgetPath, { sessionId });
    const summary = await budget.summary();
    const tokensK = Math.round(summary.tokens / 1000);
    const tokensCapK = Math.round(summary.tokensCap / 1000);
    const warn = summary.warning ? " WARN" : "";

    const pluginRoot = fileURLToPath(new URL("../..", import.meta.url));
    const defaultInstallDir = join(
      homedir(),
      ".cursor",
      "plugins",
      "local",
      "paradius-cursor-plugin",
    );
    const installDir = process.env.PARADIUS_INSTALL_DIR?.trim() || defaultInstallDir;
    const devRepo = process.env.PARADIUS_DEV_REPO?.trim() || pluginRoot;

    let installStatusLine = "";
    try {
      const state = await readInstallState(installDir);
      if (state.kind === "absent") {
        installStatusLine = renderInstallStatusLine({ kind: "absent" });
      } else if (state.kind === "corrupt") {
        installStatusLine = renderInstallStatusLine({ kind: "corrupt", error: state.error });
      } else {
        const { installed_sha, tool_version } = state.data;
        const head = spawnSync("git", ["-C", devRepo, "rev-parse", "HEAD"], { encoding: "utf8" });
        if (head.status !== 0) {
          installStatusLine = renderInstallStatusLine({ kind: "absent" });
        } else {
          const headSha = head.stdout.trim();
          let behind: number | undefined;
          if (headSha !== installed_sha && /^[a-f0-9]{40}$/.test(headSha)) {
            const count = spawnSync(
              "git",
              ["-C", devRepo, "rev-list", "--count", `${installed_sha}..${headSha}`],
              { encoding: "utf8" },
            );
            if (count.status === 0) {
              const n = Number.parseInt(count.stdout.trim(), 10);
              if (!Number.isNaN(n)) behind = n;
            }
          }
          installStatusLine = renderInstallStatusLine({
            kind: "present",
            installed_sha: installed_sha,
            head_sha: headSha,
            tool_version,
            ...(behind !== undefined ? { behind } : {}),
          });
        }
      }
    } catch {
      /* non-fatal */
    }

    const rulesAssetsDir = join(pluginRoot, "assets/rules");
    let mainRulesBlock = "";
    try {
      const mainRules = await loadRules({
        assetsDir: rulesAssetsDir,
        profile: detection.profile,
        capabilities,
        tier: "main",
        tokens: [],
      });
      if (mainRules.trim()) {
        mainRulesBlock = `\n\n[PARADIUS_MAIN_RULES]\n${mainRules}\n[/PARADIUS_MAIN_RULES]`;
      }
    } catch (err) {
      await appendLog(HOOK, cwd, {
        sessionId,
        profile: detection.profile,
        mainRulesError: err instanceof Error ? err.message : String(err),
      });
    }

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

    try {
      await purgeOld({
        cwd,
        maxAgeDays: 30,
        maxSessions: 10,
        currentSessionId: sessionId,
      });
    } catch (err) {
      await appendLog(HOOK, cwd, {
        sessionId,
        attachmentPurgeError: err instanceof Error ? err.message : String(err),
      });
    }

    try {
      const sweep = await diskSweep(cwd);
      if (sweep.removedTmp > 0 || sweep.removedOrphans > 0) {
        await appendLog(HOOK, cwd, {
          sessionId,
          diskSweep: sweep,
        });
      }
    } catch (err) {
      await appendLog(HOOK, cwd, {
        sessionId,
        diskSweepError: err instanceof Error ? err.message : String(err),
      });
    }

    let incompleteBlock = "";
    try {
      const rows = await detectIncompleteSessions(cwd, { currentSessionId: sessionId });
      incompleteBlock = renderIncompleteBlock(rows);
    } catch (err) {
      await appendLog(HOOK, cwd, {
        sessionId,
        incompleteSessionsError: err instanceof Error ? err.message : String(err),
      });
    }

    const contextLines = [
      "[PARADIUS_ACTIVE]",
      `profile=${detection.profile}`,
      `budget: ${summary.used}/${summary.cap} dispatches, ~${tokensK}K/${tokensCapK}K tokens${warn}`,
      `version=${PLUGIN_VERSION}`,
    ];
    if (installStatusLine) contextLines.push(installStatusLine);
    if (docsContextLine) contextLines.push(docsContextLine);
    try {
      const pc = await effectivePreCompletionCommand(cwd);
      contextLines.push(`precompletion: ${pc.command} (${pc.source})`);
    } catch {
      /* non-fatal */
    }
    contextLines.push("dispatcher=mcp_paradius_dispatch", "[/PARADIUS_ACTIVE]");

    const out = {
      env: {
        PARADIUS_ACTIVE_PROFILE: detection.profile,
        PARADIUS_SESSION_ID: sessionId,
        PARADIUS_PLUGIN_VERSION: PLUGIN_VERSION,
        PARADIUS_BUDGET_PATH: budgetPath,
        PARADIUS_DOCS_PATH: docsDestDir,
      },
      additional_context: contextLines.join("\n") + mainRulesBlock + incompleteBlock,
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
