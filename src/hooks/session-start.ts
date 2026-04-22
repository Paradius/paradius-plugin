import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Budget, getBudgetPath, migrateLegacyBudgetIfNeeded } from "../config/budget.js";
import { detectCapabilities } from "../config/workspace/capabilities.js";
import { detectProfile } from "../config/workspace/profiles.js";
import { detectSubmodules, renderSubmodulesBlock } from "../config/workspace/submodules.js";
import { writeActiveSession } from "../lib/active-session-registry.js";
import { purgeOld } from "../lib/attachment-store.js";
import { isParadiusDebug } from "../lib/debug-flag.js";
import { loadDirectorInjection } from "../lib/director-injection.js";
import { diskSweep } from "../lib/disk-sweep.js";
import { syncDocs } from "../lib/docs-sync.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { readInstallState } from "../lib/install-state.js";
import { appendLog } from "../lib/logger.js";
import { effectivePreCompletionCommand } from "../lib/pre-completion-config.js";
import { loadRules } from "../lib/rule-loader.js";
import { isValidSessionId } from "../lib/session-id.js";
import { detectIncompleteSessions } from "../lib/session-reconstruction.js";
import { ensureSessionScaffold } from "../lib/session-scaffold.js";
import { renderIncompleteBlock } from "../lib/session-start-render.js";
import { warnIfSessionIdShared } from "../lib/session-state.js";
import { resolveWorkspaceCwd } from "../lib/workspace-resolve.js";
import { renderInstallStatusLine } from "./install-status-render.js";

const HOOK = "session-start";
const PLUGIN_VERSION = "2.0.0-alpha.0";

interface StdinShape {
  session_id?: string;
  cwd?: string;
  /** Cursor passes the open workspace(s) here. Shape handled in workspace-resolve. */
  workspace_roots?: unknown;
  /** Email Cursor reports for the IDE account (stored in registry for drift detection). */
  user_email?: string;
}

/** RFC 5322-ish sanity check; rejects empty strings and obviously malformed values. */
function normalizeEmail(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return undefined;
  return trimmed;
}

async function main(): Promise<void> {
  try {
    const input = await readStdinJson<StdinShape>();
    const resolved = await resolveWorkspaceCwd({
      stdinCwd: input.cwd,
      stdinWorkspaceRoots: input.workspace_roots,
    });
    const cwd = resolved.cwd;
    const sessionId =
      input.session_id ?? process.env.PARADIUS_SESSION_ID ?? `sess-${Date.now().toString(36)}`;
    const detection = await detectProfile(cwd, process.env);
    const capabilities = await detectCapabilities(cwd);
    let submodules: Awaited<ReturnType<typeof detectSubmodules>> = [];
    try {
      submodules = await detectSubmodules(cwd);
    } catch (err) {
      await appendLog(HOOK, cwd, {
        sessionId,
        submodulesError: err instanceof Error ? err.message : String(err),
      });
    }

    try {
      const scaffold = await ensureSessionScaffold(cwd);
      if (scaffold.patchedGitignore) {
        await appendLog(HOOK, cwd, { sessionId, scaffold });
      }
    } catch (err) {
      await appendLog(HOOK, cwd, {
        sessionId,
        scaffoldError: err instanceof Error ? err.message : String(err),
      });
    }

    // Bug 18: publish the active session id to a global registry so the
    // long-lived MCP server (paradius_bypass, paradius_session_complete, ...)
    // can attribute tool calls to the right chat session when its own env is
    // frozen. Silent failure is acceptable — the registry is advisory.
    if (isValidSessionId(sessionId)) {
      const ideEmail =
        normalizeEmail(input.user_email) ?? normalizeEmail(process.env.CURSOR_USER_EMAIL);
      await writeActiveSession(
        {
          session_id: sessionId,
          workspace_cwd: cwd,
          activated_at: Date.now(),
          pid: process.pid,
          ...(ideEmail ? { ide_email: ideEmail } : {}),
        },
        cwd,
      );
    }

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
          installStatusLine = renderInstallStatusLine({
            kind: "present",
            installed_sha,
            tool_version,
          });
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

    const rulesAssetsDir = join(pluginRoot, "rules");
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
    const commandsDestDir = join(cwd, ".cursor/commands");
    const commandsSourceDir = join(pluginRoot, "assets/commands");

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

    // Slash-command mirror: assets/commands → .cursor/commands. Verbatim copy
    // (empty header) so Cursor can parse YAML frontmatter from byte 0. Runs
    // with the same lock as docs so concurrent session-start hooks serialize.
    let commandsSyncPayload: Record<string, unknown> | undefined;
    let commandsSyncError: string | undefined;
    try {
      const commandsResult = await syncDocs({
        sourceDir: commandsSourceDir,
        destDir: commandsDestDir,
        lockFile: docsLockFile,
        header: () => "",
      });
      commandsSyncPayload = {
        added: commandsResult.added.length,
        updated: commandsResult.updated.length,
        removed: commandsResult.removed.length,
        unchanged: commandsResult.unchanged,
        skipped: commandsResult.skipped.length,
        durationMs: commandsResult.durationMs,
      };
    } catch (err) {
      commandsSyncError = err instanceof Error ? err.message : String(err);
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
      const sweep = await diskSweep(cwd, {
        currentSessionId: sessionId,
        maxAgeDays: 30,
        maxSessions: 10,
      });
      if (sweep.removedTmp > 0 || sweep.removedOrphans > 0 || sweep.removedBudget > 0) {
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
      `session_id=${sessionId}`,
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
    contextLines.push(
      "dispatcher=mcp_paradius_dispatch (MCP tool available in this session — call directly)",
      "[/PARADIUS_ACTIVE]",
    );

    let directorBlock = "";
    let directorInjectionError: string | undefined;
    try {
      directorBlock = `\n\n${await loadDirectorInjection(pluginRoot)}`;
    } catch (err) {
      directorInjectionError = err instanceof Error ? err.message : String(err);
    }

    const submodulesBlock = renderSubmodulesBlock(submodules);
    const combinedContext =
      contextLines.join("\n") + mainRulesBlock + submodulesBlock + incompleteBlock + directorBlock;

    const out = {
      env: {
        PARADIUS_ACTIVE_PROFILE: detection.profile,
        PARADIUS_SESSION_ID: sessionId,
        PARADIUS_PLUGIN_VERSION: PLUGIN_VERSION,
        PARADIUS_BUDGET_PATH: budgetPath,
        PARADIUS_DOCS_PATH: docsDestDir,
      },
      additional_context: combinedContext,
      additionalContext: combinedContext,
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: combinedContext,
      },
    };
    const debugFields = isParadiusDebug()
      ? {
          cwdTried: resolved.tried,
          processCwd: process.cwd(),
          stdinKeys: Object.keys(input),
          hasWorkspaceRoots: Array.isArray(input.workspace_roots),
          envWorkspaceKeys: Object.keys(process.env).filter((k) =>
            /^(PARADIUS|CURSOR|VSCODE|WORKSPACE)_/.test(k),
          ),
          envWorkspaceCandidates: {
            CURSOR_PROJECT_DIR: process.env.CURSOR_PROJECT_DIR,
            CURSOR_WORKSPACE: process.env.CURSOR_WORKSPACE,
            CURSOR_WORKSPACE_LABEL: process.env.CURSOR_WORKSPACE_LABEL,
            WORKSPACE_FOLDER_PATHS: process.env.WORKSPACE_FOLDER_PATHS,
            VSCODE_CWD: process.env.VSCODE_CWD,
            PARADIUS_CWD: process.env.PARADIUS_CWD,
          },
          contextHead: combinedContext.slice(0, 200),
          contextTail: combinedContext.slice(-200),
        }
      : {};

    await appendLog(HOOK, cwd, {
      sessionId,
      profile: detection.profile,
      profileSource: detection.source,
      budget: summary,
      // Top-level canonical field: `workspaceCwd` is the resolved workspace
      // path that every other hook and MCP tool should agree on. Kept
      // alongside `cwdSource` for provenance debugging.
      workspaceCwd: cwd,
      cwdSource: resolved.source,
      emitBytes: Buffer.byteLength(JSON.stringify(out), "utf8"),
      emitKeys: Object.keys(out),
      ...debugFields,
      ...(directorInjectionError ? { directorInjectionError } : {}),
      ...(docsSyncPayload ? { docsSync: docsSyncPayload } : {}),
      ...(docsSyncError ? { docsSyncError } : {}),
      ...(commandsSyncPayload ? { commandsSync: commandsSyncPayload } : {}),
      ...(commandsSyncError ? { commandsSyncError } : {}),
    });
    emit(out);
  } catch (err) {
    emitError(HOOK, err, false);
  }
}

void main();
