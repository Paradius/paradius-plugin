# Paradius plugin — overview

> Single reference, optimized for LLM readers. Dense tables, exact paths, no prose filler.
> Lives at `assets/docs/paradius/OVERVIEW.md` in the dev repo; auto-synced to `<workspace>/.cursor/docs/paradius/OVERVIEW.md` on every `sessionStart`.
> Paired with [`internals/architecture.md`](../internals/architecture.md) (plugin-updater audience).

---

## 1. Identity

- **What**: Cursor plugin that imposes a deterministic 3-tier LLM runtime on top of a normal Cursor chat.
- **Why**: Cursor native can't enforce "Main never picks code", "executor never runs Opus", "dispatch budget respected", "MCP result stays small". Paradius enforces via hooks (fail-closed) + rules (soft).
- **How**: `sessionStart` hook injects main rules + docs-sync; MCP server (`paradius_dispatch`) spawns `cursor-agent --print` subagents per role (falls back to `agent` on PATH); hooks gate every tool call; breadcrumbs + NDJSON log capture audit.
- **Audience**: Main session (Opus-tier) + other AI assistants operating against the same workspace.
- **Status**: v2 alpha (`PLUGIN_VERSION = "2.0.0-alpha.0"`).

---

## 2. Mental model

```mermaid
flowchart TD
  client[Client human] -- prompts --> main[Main chat / Opus 4.7]
  main -- paradius_dispatch --> coord[Coordinator / Sonnet]
  main -- paradius_dispatch --> exec[Executor / Composer-2]
  coord -- paradius_dispatch × N --> exec2[Executors]
  coord -- paradius_dispatch --> coord2[Coordinator nested]
  exec -- result <=2k tokens --> coord
  exec2 -- result <=2k tokens --> coord
  coord -- result <=2k tokens --> main
  exec -- result <=2k tokens --> main
  main -- breadcrumbs/logs --> disk[(.cursor-session/)]
  coord --> disk
  exec --> disk
```

- MCP `result` string = hot comms channel (≤2k tokens per tier).
- Breadcrumbs + NDJSON logs = cold audit trail (read only on debug / recovery / handoff).

---

## 3. Tiers

<!-- paradius:gen section="roles-summary" -->
| Tier | Count |
|---|---|
| Coordinator | 2 |
| Executor | 16 |

**Total: 18 roles** (auto-generated from `src/config/roles/data.ts`).
<!-- /paradius:gen -->

| Tier | Who | Model alias | Model id | Allowed | Forbidden | Result cap |
|---|---|---|---|---|---|---|
| `main` | Main session (this chat) | — (Opus implicit) | — | think, plan, talk to client, `AskQuestion`, ≤3 tiny Read/Grep before mutator dispatch, dispatch | pick code, `Task` tool, `cursor-agent` shell, nested in ROLES table | — |
| `coordinator` | Coordinator tier (`planner`, `plugin-updater`) | `SONNET` | `claude-4.6-sonnet-medium-thinking` | decompose, dispatch execs, dispatch other coords (divide+conquer), synthesize | pick code directly, read docs directly (delegate), be Opus | ≤2000 tokens |
| `executor` | Executor tier (role pool) | `COMPOSER` (default) / `SONNET` (heavy) | `composer-2` / `claude-4.6-sonnet-medium-thinking` | read, write, run tests, investigate ONE atomic task | dispatch other roles, be Opus | ≤2000 tokens |

- No depth cap on nested dispatch. Only invariant: no Opus downstream of Main.
- Model roster hard-coded in [`src/config/workspace/models.ts`](../../../src/config/workspace/models.ts). `SONNET_LIGHT` (`claude-4.5-sonnet-thinking`) is the only fallback.

---

## 4. Components inventory

### Auto-generated counts (models + knowledge packs)

<!-- paradius:gen section="models" -->
**Model aliases: 4**

| Alias | CLI model id |
|---|---|
| `COMPOSER` | `composer-2-fast` |
| `FALLBACK` | `composer-2-fast` |
| `SONNET` | `claude-4.6-sonnet-medium-thinking` |
| `SONNET_LIGHT` | `claude-4.5-sonnet-thinking` |

No Opus alias: Main session may be Opus (implicit); declared roles must not (enforced by `nested-opus-guard.ts`).
<!-- /paradius:gen -->

<!-- paradius:gen section="knowledge-packs" -->
| Pack | Mini-guides | `_index.md` | `OVERVIEW.md` |
|---|---|---|---|
| `design-patterns` | 22 | yes | no |
| `kotlin-spring` | 9 | yes | yes |
<!-- /paradius:gen -->

| Kind | Count | Path | Consumed by |
|---|---|---|---|
| Core rules (always load) | 6 | [`rules/core/`](../../../rules/core/) | all tiers |
| Main rules | 3 | [`rules/main/`](../../../rules/main/) | Main only, injected by `sessionStart` |
| Coordinator rules | 5 | [`rules/coordinator/`](../../../rules/coordinator/) | coordinators, injected by dispatcher |
| Profile rules (flutter / simpl) | 8 + 13 | [`rules/flutter/`](../../../rules/flutter/), [`rules/simpl/`](../../../rules/simpl/) | Flutter roles with capability tokens |
| Profile rules (kotlin + kotlin-simpl + spring + simpl-spring) | 6 + 4 + 8 + 6 | [`rules/kotlin/`](../../../rules/kotlin/), [`rules/kotlin-simpl/`](../../../rules/kotlin-simpl/), [`rules/spring/`](../../../rules/spring/), [`rules/simpl-spring/`](../../../rules/simpl-spring/) | Kotlin-Spring roles; `kotlin-simpl/` co-loads when `simpl-spring` capability active (`CAPABILITY_SIBLINGS` in `src/lib/rule-loader.ts`) |
| Internals docs | 1+ | [`assets/docs/internals/`](../internals/) | `plugin-updater` role only |
| Shared docs | this + `design-patterns/` + `kotlin-spring/` (counts in §4 knowledge-packs table) + profile docs | [`assets/docs/paradius/`](./) | all tiers (auto-synced to workspace) |
| Skills | 12 | [`skills/`](../../../skills/) | Main chat |
| Hooks | 8 | [`src/hooks/`](../../../src/hooks/) + [`hooks/hooks-cursor.json`](../../../hooks/hooks-cursor.json) | Cursor runtime |
| MCP tools | 3 | [`src/mcp-server/tools/`](../../../src/mcp-server/tools/) | Main + coordinators |
| Roles | 19 | [`src/config/roles/data.ts`](../../../src/config/roles/data.ts) | dispatcher |
| CLIs | `paradius` (`recover` / `metrics` / `analytics`), `paradius-attach`, `paradius-install`, `paradius-doctor` | [`src/cli/`](../../../src/cli/), [`src/bin/`](../../../src/bin/), [`scripts/`](../../../scripts/) | human + plugin-updater |
| Analytics dashboard | 1 server + 1 static HTML | [`src/dashboard/server.ts`](../../../src/dashboard/server.ts), [`src/dashboard/index.html`](../../../src/dashboard/index.html) | human (local browser on `127.0.0.1`) |

---

## 5. Roles catalog

Source of truth: [`src/config/roles/data.ts`](../../../src/config/roles/data.ts). Tier + model are contractual.

<!-- paradius:gen section="roles-catalog" -->
### core

| Role | Tier | Model | MCPs |
|---|---|---|---|
| `adversarial-attacker` | executor | SONNET | — |
| `analogy-builder` | executor | COMPOSER | — |
| `code-reviewer` | executor | SONNET | — |
| `docs-researcher` | executor | SONNET | `context7` |
| `enforcer` | executor | SONNET | — |
| `explore` | executor | COMPOSER | — |
| `implementer` | executor | COMPOSER | `dart?`, `figma?` |
| `perspective-architect` | executor | SONNET | — |
| `planner` | coordinator | SONNET | `paradius` |
| `plugin-implementer` | executor | COMPOSER | `paradius`, `context7` |
| `structured-explainer` | executor | SONNET | — |
| `verifier` | executor | COMPOSER | — |

### flutter

| Role | Tier | Model | MCPs |
|---|---|---|---|
| `flutter-app-builder` | executor | COMPOSER | `dart`, `figma?` |
| `flutter-test-writer` | executor | COMPOSER | `dart` |

### kotlin-spring

| Role | Tier | Model | MCPs |
|---|---|---|---|
| `kotlin-spring-app-builder` | executor | COMPOSER | `context7` |
| `kotlin-spring-test-writer` | executor | COMPOSER | `context7?` |

### plugin-internal

| Role | Tier | Model | MCPs |
|---|---|---|---|
| `plugin-architect` | executor | SONNET | — |
| `plugin-updater` | coordinator | SONNET | `paradius`, `context7` |
<!-- /paradius:gen -->

- Knowledge-docs pool: [`assets/docs/paradius/kotlin-spring/`](../kotlin-spring/) — see the knowledge-packs table in §4 for the current mini-guide count per pack.
- `kotlin/` is canonical (Effective Kotlin); `kotlin-simpl/` is observational (SIMPL Kotlin dialect) and auto-loads whenever `simpl-spring` capability is active.

- Tokens ending in `?` (e.g. `flutter?`, `simpl?`) mean capability-conditional: loaded iff the workspace profile matches.
- `permission_policy` defaults to `standard`; `strict-read-only` enforces no writes at hook level.

---

## 6. Skills catalog (Main only)

Source: [`skills/*/SKILL.md`](../../../skills/). Discovered by Cursor, invoked when user intent matches.

| Skill | Use when |
|---|---|
| [`using-plugin`](../../../skills/using-plugin/SKILL.md) | Start of any session — establishes director behavior. |
| [`orchestrator`](../../../skills/orchestrator/SKILL.md) | Route incoming task: classify as inline / dispatch-planner / dispatch-executor / execute-plan. |
| [`brainstorming`](../../../skills/brainstorming/SKILL.md) | Before any creative work — gates understanding via `AskQuestion`. |
| [`outlier-brainstorm`](../../../skills/outlier-brainstorm/SKILL.md) | Divergent design brainstorming — uses the 22 design-pattern mini-guides (replaces the removed `outlier` **role**; invoke as a skill, not `paradius_dispatch`). |
| [`writing-plans`](../../../skills/writing-plans/SKILL.md) | Multi-step task with spec — decide inline plan vs dispatch `planner`. Enforces RED/GREEN pairing for implementation subtasks. |
| [`test-driven-development`](../../../skills/test-driven-development/SKILL.md) | Any implementation task — RED test first, GREEN implementation second. `HARD-GATE`; `FORBIDDEN-VOCABULARY`. Companion: `testing-anti-patterns.md`. |
| [`executing-plans`](../../../skills/executing-plans/SKILL.md) | Approved plan ready to execute — dispatches subtasks in order; `HARD-GATE` on out-of-order execution. |
| [`systematic-debugging`](../../../skills/systematic-debugging/SKILL.md) | Any bug / test failure / unexpected behavior before fixes. |
| [`review-gates`](../../../skills/review-gates/SKILL.md) | After execution — Gate A (spec compliance) + Gate B (code quality). Both must pass before `verification-before-completion`. `HARD-GATE`. |
| [`verification-before-completion`](../../../skills/verification-before-completion/SKILL.md) | Before claiming done / committing / PR — evidence before assertions. Downstream of `review-gates`. |
| [`requesting-code-review`](../../../skills/requesting-code-review/SKILL.md) | Major feature complete, before merge. |
| [`receiving-code-review`](../../../skills/receiving-code-review/SKILL.md) | Review feedback arrives — audit before applying. |

Planning + verification disciplines also live as **coordinator rules** ([`03-plan-before-dispatch.mdc`](../../../rules/coordinator/03-plan-before-dispatch.mdc), [`04-verify-executor-output.mdc`](../../../rules/coordinator/04-verify-executor-output.mdc)) so they enforce at the middle tier too.

Execution loop (`orchestrator → writing-plans → test-driven-development → executing-plans → review-gates → verification-before-completion`) is covered by the runtime breadcrumb-order test [`tests/integration/execution-loop-runtime.test.mjs`](../../../tests/integration/execution-loop-runtime.test.mjs) (full path vs coordination-shortcut).

---

## 7. Hooks catalog

Source: [`hooks/hooks-cursor.json`](../../../hooks/hooks-cursor.json) + [`src/hooks/`](../../../src/hooks/). Fail-closed policy per hook is listed in the hook table below; it is auto-generated from `hooks/hooks-cursor.json`. Some hooks (`afterMCPExecution`, `preCompact`, `preToolUse`, `sessionStart`) are fail-open by design — see plan A for the explicit trade-offs.

<!-- paradius:gen section="hooks" -->
| Event | Hook | Matcher | failClosed | Timeout |
|---|---|---|---|---|
| afterMCPExecution | `after-mcp-dispatch` | `paradius_dispatch` | no | — |
| beforeMCPExecution | `before-mcp-bypass-confirm-tier` | `paradius_bypass_confirm` | yes | 5s |
| beforeMCPExecution | `before-mcp-dispatch` | `paradius_dispatch` | yes | 10s |
| beforeReadFile | `before-read-file-secrets` | `\.env|\.envrc|credentials|secrets\.json|\.key|\.pem|id_rsa|id_dsa|id_ed25519|id_ecdsa|id_ed25519_sk|id_ecdsa_sk|kubeconfig|\.npmrc|\.netrc|\.pypirc|\.tfvars|\.tfstate|application_default|firebase-service|\.kube` | yes | — |
| beforeShellExecution | `before-shell-agent-deny` | `(^|[;&|`]|\$\(|\s)(cursor-agent|agent)(\s|$)|(^|\s)\S*/(?:cursor-)?agent(\s|$)` | yes | — |
| beforeShellExecution | `before-shell-mutator-deny` | — | yes | — |
| preCompact | `before-compact-warn` | — | no | — |
| preToolUse | `before-tool-task-deny` | `Task` | yes | — |
| sessionStart | `session-start` | — | no | — |

**failClosed coverage: 67%** — omitting: `after-mcp-dispatch`, `before-compact-warn`, `session-start`.

_(Auto-generated from `hooks/hooks-cursor.json`. Any claim of "all failClosed" above must match this table or the build fails.)_
<!-- /paradius:gen -->

Shell policy table (see [`src/lib/shell-mutator-policy.ts`](../../../src/lib/shell-mutator-policy.ts) + [`src/lib/command-classifier.ts`](../../../src/lib/command-classifier.ts)):

| Classifier | Main (no subagent) | Subagent = `plugin-updater` in `$PARADIUS_DEV_REPO` | Other subagents |
|---|---|---|---|
| `safe` / `unknown` | allow | allow | allow |
| `mutator-local` (commit, add, stash, rebase, …) | allow | allow | deny |
| `mutator-remote` (push, pull, fetch --prune) | **ask** | allow | deny |
| `catastrophic` (push --force, reset --hard, clean -fd, branch -D main) | **ask** | deny | deny |
| `install-forbidden` (`pnpm paradius-install`) | **deny always** | deny | deny |

---

## 8. MCP tools

Exposed by the MCP server at [`src/mcp-server/server.ts`](../../../src/mcp-server/server.ts).

**Why keep `paradius_dispatch` instead of the native `Task` tool?** See ADR [`001-task-vs-paradius-dispatch.md`](../../../../docs/plugin-refactor-v2/ADRs/001-task-vs-paradius-dispatch.md) (repository docs; cascade + budget + hooks rationale).

### `paradius_dispatch`

```ts
input  { role: string; task: string; context?: string[]; profile?: "simpl"|"core"; timeout_ms?: number; subtask_id?: string }
output {
  ok: boolean; result: string; session_id: string; duration_ms: number;
  usage: { input: number; output: number; cacheRead: number };
  tool_calls: number; breadcrumb_path: string;
  plan?:      { path: string; subtasks: { id: string; title: string }[] };   // planner only
  decisions?: string[];                                                       // any role (auto-extracted from assistant output)
  error?: { code: "AUTH_ERROR"|"NETWORK_ERROR"|"TIMEOUT"|"BUDGET_EXCEEDED"|"CANCELLED"|"INVALID_ROLE"|"ACP_ERROR"|"UNKNOWN"; message: string }
}
```

Runs the role's configured model via `cursor-agent --print --model <id>` (or `agent` if only that is on PATH) under subagent env (`PARADIUS_SUBAGENT_SESSION=1`, `PARADIUS_SUBAGENT_ROLE=<role>`, `PARADIUS_PARENT_DISPATCH_ID=<id>`, `PARADIUS_SUBTASK_ID=<id>`). Gated by `before-mcp-dispatch` hook; output capped by `after-mcp-dispatch` hook. `decisions` are parsed from a fenced `paradius-decisions` JSON block in the assistant output by `tryParseDecisionsFromAssistantText` ([`src/dispatcher/extract-plan.ts`](../../../src/dispatcher/extract-plan.ts)); when present they're propagated to the breadcrumb and (if `subtask_id` was set on the MCP call, mapped internally to `subtaskId`) to `budget.active_plan.subtasks[i].decisions`.

### `paradius_recover_session`

```ts
input  { session_id: string }
output { ok: true; summary_markdown: string; structured: SessionSummary } | { ok: false; error: { code: "INVALID_INPUT"|"NOT_FOUND"; message: string } }
```

Rebuilds a markdown summary from budget (`.cursor-session/budget/<id>.json`) + breadcrumbs (`.cursor-session/<id>/`). Used after crash / cross-chat continuation.

### `paradius_session_complete`

```ts
input  { session_id: string; outcome?: "gates-passed"|"user-closed"|"other"; note?: string }
output { ok: true; marker_path: string } | { ok: false; error: { code: "INVALID_INPUT"|"WRITE_FAILED"; message: string } }
```

Writes the `.session.done` marker atomically. Call **after** `review-gates` Gate A + Gate B pass, or when the user explicitly closes a session. Idempotent. Only sessions without this marker (and with `running`/`fail`/`trunc` dispatches + idle >5min) are reported as incomplete by `detectIncompleteSessions`.

---

## 9. Flow A — normal dispatch

```mermaid
sequenceDiagram
  participant Client
  participant Main as Main session
  participant Hook as beforeMCP hook
  participant MCP as paradius_dispatch
  participant Disp as dispatcher/session
  participant Exec as agent (role)
  participant After as afterMCP hook
  participant FS as .cursor-session/

  Client->>Main: "implement X"
  Main->>Main: tiny exploration (≤3 Read) + plan
  Main->>MCP: paradius_dispatch({role:"implementer", task:"…"})
  MCP->>Hook: invoke
  Hook->>FS: check budget file
  Hook->>Hook: no-Opus-nested guard
  Hook->>Hook: intent-classify → modify → ask OR state
  Hook-->>MCP: {permission:"allow"}
  MCP->>Disp: runDispatch()
  Disp->>Exec: spawn with env (PARADIUS_SUBAGENT_*)
  Exec->>FS: writes breadcrumb
  Exec-->>Disp: stream-json result
  Disp-->>MCP: DispatchOutput
  MCP->>After: invoke
  After->>FS: read budget (update counters)
  After->>After: token cap (≤2000 soft / ≤3000 hard)
  After-->>Main: tool_output + [PARADIUS_STATUS] line
  Main->>Client: synthesized answer
```

---

## 10. Flow B — plugin-updater lifecycle

Source: [`src/roles/plugin-updater/index.ts`](../../../src/roles/plugin-updater/index.ts).

```mermaid
sequenceDiagram
  participant Main as Main
  participant MCP as paradius_dispatch
  participant PU as plugin-updater (coord)
  participant Git as git (dev repo, read-only)
  participant Pnpm as pnpm (dev repo)
  participant Client

  Main->>MCP: paradius_dispatch({role:"plugin-updater"})
  MCP->>PU: run lifecycle in-process (no LLM)
  PU->>PU: resolveDevRepo from $PARADIUS_DEV_REPO
  opt caller-supplied work
    PU->>PU: run work() callback (file writes)
  end
  PU->>Pnpm: pnpm test + pnpm build + pnpm paradius-doctor
  PU->>Git: git status --porcelain (read-only)
  alt validation fails
    PU-->>Main: {ok:false, "Failed at step validate. <pnpm output>"}
  else validation green
    PU-->>Main: {ok:true, "Validation passed. Worktree has N pending changes: …"}
    Main->>Client: relay diff + suggest commit/push (deliberate human action)
    Client->>Client: git commit / git push / pnpm paradius-install (all manual, in a real terminal)
  end
```

- The lifecycle is **validator-only**: never stashes, commits, or pushes. The agent helps you iterate; you decide when to publish.
- Subagent git mutators are denied for every role. Promotion (`pnpm paradius-install`) is also denied from chat — must run in a real terminal.

---

## 11. Flow C — session recovery

```mermaid
sequenceDiagram
  participant Client
  participant Main
  participant Hook as sessionStart hook
  participant FS as .cursor-session/
  participant Rec as paradius_recover_session
  participant Done as paradius_session_complete

  Client->>Main: new chat after crash
  Hook->>FS: detectIncompleteSessions (stale idle > 5min)
  alt disrupted dispatches + stale
    Hook-->>Main: additional_context "Incomplete sessions: …" (kind=disrupted)
  else pending subtasks on active_plan + stale
    Hook-->>Main: additional_context (kind=plan-incomplete)
  else all dispatches ok, no marker, idle + stale
    Hook-->>Main: additional_context (kind=unclosed)
  else structured .session.done or not applicable
    Hook-->>Main: (no incomplete banner)
  end
  Main->>Client: offer to recover when listed
  Client->>Main: "yes, recover <id>"
  Main->>Rec: paradius_recover_session({session_id:"<id>"})
  Rec->>FS: read budget/<id>.json (incl. active_plan) + <id>/breadcrumbs/*.md (subtask_id → subtaskId + decisions)
  Rec->>Rec: buildTree(dispatches) + resolve currentSubtaskId (next in_flight|pending)
  Rec-->>Main: {ok:true, summary_markdown, structured{active_plan, currentSubtaskId, …}}
  Main->>Client: present summary + propose continuation from currentSubtaskId
  Note over Main,Done: On clean completion (Gate A+B pass)
  Main->>Done: paradius_session_complete({session_id, outcome:"gates-passed"})
  Done->>FS: atomic write .session.done
```

- **Plan tracking** (session-recovery refactor waves 1–4 + gap-fix doc 15): `budget.json` carries `active_plan { path, planner_dispatch_id, subtasks: [{id, title, status, breadcrumb_path, decisions}] }`. Planner output includes `plan{path, subtasks}`; dispatcher populates budget. Executors receive `subtask_id` on the MCP call (mapped internally to `DispatchInput.subtaskId`); when they emit a `paradius-decisions` JSON block, `print-session.ts` auto-extracts it, writes it into the breadcrumb body, mirrors it into `budget.active_plan.subtasks[i].decisions`, and surfaces it on `DispatchOutput.decisions`.
- **Closed vs incomplete**: a structured `.session.done` means the session is closed for recovery. Without it, `detectIncompleteSessions` may still report **`unclosed`** when every dispatch is `ok` but there is no marker and the tree has been idle long enough (clean exit never called). It reports **`plan-incomplete`** when `active_plan` has pending subtasks, and **`disrupted`** when any dispatch is `running`/`fail`/`trunc` (all require stale idle unless corrupt marker).
- Alt: `paradius recover <id>` CLI ([`src/cli/recover-cmd.ts`](../../../src/cli/recover-cmd.ts)) produces the same markdown from terminal.

---

## 12. Filesystem contract

Everything ephemeral lives under `<workspace>/.cursor-session/`:

```
.cursor-session/
├── <sessionId>/                 # breadcrumb dir per session
│   ├── 001-<role>.md            # full audit per dispatch
│   ├── 002-…md
│   └── .session.done            # marker written on clean exit
├── budget/
│   └── <sessionId>.json         # atomic, file-locked (O_EXCL)
├── attachments/
│   └── <sessionId>/
│       ├── 001-<desc>.png       # atomic writes (tmp+rename)
│       └── manifest.json        # locked; purged by sessionStart
├── logs/
│   ├── paradius.ndjson          # structured log (append-only)
│   └── paradius.<ts>.ndjson.gz  # rotated (10MB or daily, 14 kept)
├── askq-state.json              # AskQuestion TTL gate state
└── docs-sync.lock               # docs-sync exclusive lock
```

Plus the plugin auto-syncs shared docs on `sessionStart`:

```
<workspace>/.cursor/docs/paradius/          ← mirror of assets/docs/paradius/
├── OVERVIEW.md (this file)
├── simpl-decision-trees-extended.md
├── simpl-flo-dev-playbook.md
└── simpl-widget-catalog.md
```

---

## 13. Environment variables

Environment variables consumed by Paradius are listed below, auto-generated from `process.env.PARADIUS_*` usages across compiled sources (plus related reads such as dashboard port parsing). Contracts:

- `PARADIUS_SESSION_ID` is set by `sessionStart`; override only in tests.
- `PARADIUS_SUBAGENT_*` are set by the dispatcher for child processes.
- `PARADIUS_ACTIVE_PROFILE` is exported by `sessionStart` (canonical). `PARADIUS_PROFILE` remains supported for profile detection from env.

Meaning/default columns are intentionally omitted here — see hook and dispatcher source when debugging.

<!-- paradius:gen section="env-vars" -->
| Env var | Readers |
|---|---|
| `PARADIUS_ACTIVE_PROFILE` | `dist/config/roles/index.mjs`, `dist/config/workspace/profiles.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/after-mcp-dispatch.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/session-start.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_ACTIVE_SESSION_ROOT` | `dist/bin/whoami.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/before-shell-agent-deny.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/hooks/before-tool-task-deny.mjs`, `dist/hooks/session-start.mjs`, `dist/lib/active-session-registry.mjs`, `dist/lib/session-state.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-bypass-confirm.mjs`, `dist/mcp-server/tools/paradius-bypass.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/roles/plugin-updater/dispatch-wiring.mjs` |
| `PARADIUS_ALLOW_ESCAPE_HATCHES` | `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-session-complete.mjs` |
| `PARADIUS_BYPASS_ROOT` | `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/before-shell-agent-deny.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/hooks/before-tool-task-deny.mjs`, `dist/lib/bypass-nonce.mjs`, `dist/lib/bypass-state.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-bypass-confirm.mjs`, `dist/mcp-server/tools/paradius-bypass.mjs` |
| `PARADIUS_CONFIRM_USER_CLOSE` | `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-session-complete.mjs` |
| `PARADIUS_CURSOR_AGENT_BIN` | `dist/bin/whoami.mjs`, `dist/dispatcher/print-client.mjs`, `dist/dispatcher/resolve-binary.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_CWD` | `dist/bin/attach.mjs`, `dist/bin/sync-docs.mjs`, `dist/cli/analytics-cmd.mjs`, `dist/cli/metrics-cmd.mjs`, `dist/hooks/after-mcp-dispatch.mjs`, `dist/hooks/before-compact-warn.mjs`, `dist/hooks/before-mcp-bypass-confirm-tier.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/before-read-file-secrets.mjs`, `dist/hooks/before-shell-agent-deny.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/hooks/before-tool-task-deny.mjs`, `dist/hooks/session-start.mjs`, `dist/lib/attachment-store.mjs`, `dist/lib/hook-cwd.mjs`, `dist/lib/plugin-repo.mjs`, `dist/lib/session-reconstruction.mjs`, `dist/lib/workspace-resolve.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/mcp-server/tools/paradius-recover.mjs`, `dist/paradius.mjs`, `dist/roles/plugin-updater/index.mjs` |
| `PARADIUS_DASHBOARD_PORT` | `dist/cli/analytics-cmd.mjs`, `dist/paradius.mjs` |
| `PARADIUS_DEBUG` | `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/session-start.mjs`, `dist/lib/debug-flag.mjs` |
| `PARADIUS_DEV_REPO` | `dist/hooks/session-start.mjs`, `dist/lib/plugin-repo.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/roles/plugin-updater/index.mjs` |
| `PARADIUS_GATE_MODE` | `dist/hooks/before-mcp-dispatch.mjs` |
| `PARADIUS_INSTALL_DIR` | `dist/cli/analytics-cmd.mjs`, `dist/dashboard/server.mjs`, `dist/hooks/session-start.mjs`, `dist/paradius.mjs` |
| `PARADIUS_LOG_SCOPE` | `dist/cli/analytics-cmd.mjs`, `dist/cli/metrics-cmd.mjs`, `dist/dashboard/server.mjs`, `dist/dispatcher/print-session.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/after-mcp-dispatch.mjs`, `dist/hooks/before-compact-warn.mjs`, `dist/hooks/before-mcp-bypass-confirm-tier.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/before-read-file-secrets.mjs`, `dist/hooks/before-shell-agent-deny.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/hooks/before-tool-task-deny.mjs`, `dist/hooks/session-start.mjs`, `dist/lib/disk-sweep.mjs`, `dist/lib/logger.mjs`, `dist/lib/metrics-queries.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-bypass-confirm.mjs`, `dist/mcp-server/tools/paradius-bypass.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/mcp-server/tools/paradius-session-complete.mjs`, `dist/paradius.mjs` |
| `PARADIUS_PARENT_DISPATCH_ID` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_PROFILE` | `dist/config/roles/index.mjs`, `dist/config/workspace/profiles.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/after-mcp-dispatch.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/session-start.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_RECORD` | `dist/dispatcher/print-client.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_REPLAY` | `dist/dispatcher/print-client.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_ROUTING_GATE` | `dist/hooks/before-mcp-dispatch.mjs` |
| `PARADIUS_SESSION_DIR` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_SESSION_ID` | `dist/bin/attach.mjs`, `dist/cli/metrics-cmd.mjs`, `dist/dispatcher/print-session.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/after-mcp-dispatch.mjs`, `dist/hooks/before-compact-warn.mjs`, `dist/hooks/before-mcp-bypass-confirm-tier.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/before-read-file-secrets.mjs`, `dist/hooks/before-shell-agent-deny.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/hooks/before-tool-task-deny.mjs`, `dist/hooks/session-start.mjs`, `dist/lib/disk-sweep.mjs`, `dist/lib/logger.mjs`, `dist/lib/session-state.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-bypass-confirm.mjs`, `dist/mcp-server/tools/paradius-bypass.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/mcp-server/tools/paradius-session-complete.mjs`, `dist/paradius.mjs`, `dist/roles/plugin-updater/dispatch-wiring.mjs` |
| `PARADIUS_STOPWHEN_TEST` | `dist/cli/analytics-cmd.mjs`, `dist/paradius.mjs` |
| `PARADIUS_STRICT_JSON` | `dist/dispatcher/print-client.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_SUBAGENT_DISPATCH_ID` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_SUBAGENT_PARENT_SESSION` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_SUBAGENT_ROLE` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/lib/shell-mutator-policy.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_SUBAGENT_SESSION` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/before-mcp-bypass-confirm-tier.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/lib/shell-mutator-policy.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_SUBTASK_ID` | `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs` |
| `PARADIUS_TEST_NDJSON_MAX_BYTES` | `dist/dispatcher/print-session.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/after-mcp-dispatch.mjs`, `dist/hooks/before-compact-warn.mjs`, `dist/hooks/before-mcp-bypass-confirm-tier.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/hooks/before-read-file-secrets.mjs`, `dist/hooks/before-shell-agent-deny.mjs`, `dist/hooks/before-shell-mutator-deny.mjs`, `dist/hooks/before-tool-task-deny.mjs`, `dist/hooks/session-start.mjs`, `dist/lib/disk-sweep.mjs`, `dist/lib/logger.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-bypass-confirm.mjs`, `dist/mcp-server/tools/paradius-bypass.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/mcp-server/tools/paradius-session-complete.mjs` |
| `PARADIUS_UPSTREAM_URL` | `dist/lib/plugin-repo.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/roles/plugin-updater/index.mjs` |
| `PARADIUS_USER_CONFIG` | `dist/config/overlay/loader.mjs`, `dist/config/workspace/models.mjs`, `dist/dispatcher/print-session.mjs`, `dist/dispatcher/run.mjs`, `dist/dispatcher/session.mjs`, `dist/hooks/before-mcp-dispatch.mjs`, `dist/mcp-server.mjs`, `dist/mcp-server/tools/paradius-dispatch.mjs`, `dist/paradius.mjs` |
<!-- /paradius:gen -->

### Package scripts (`package.json`)

Scripts are hyphenated (`paradius-recover`, `gen:overview`, …). Colon aliases such as `paradius:recover` are not part of this package.

<!-- paradius:gen section="scripts" -->
| Script | Command |
|---|---|
| `doctor` | `node scripts/paradius-doctor.mjs` |
| `paradius-analytics` | `node dist/paradius.mjs analytics` |
| `paradius-attach` | `node dist/bin/attach.mjs` |
| `paradius-cost-report` | `node dist/paradius.mjs cost-report` |
| `paradius-diagnose` | `node scripts/paradius-diagnose.mjs` |
| `paradius-doctor` | `node scripts/paradius-doctor.mjs` |
| `paradius-install` | `node scripts/paradius-install.mjs` |
| `paradius-recover` | `node dist/paradius.mjs recover` |
| `paradius-sync-docs` | `node dist/bin/sync-docs.mjs` |
| `paradius-whoami` | `node dist/bin/whoami.mjs` |
| `sync` | `node scripts/paradius-install.mjs` |
<!-- /paradius:gen -->

---

## 14. Hard enforcement (no bypass)

Enforced by hooks; fail-closed; an agent cannot argue past these.

| Rule | Hook | Effect on violation |
|---|---|---|
| Dispatch budget cap (default 10 / session, role limits) | `before-mcp-dispatch` | `deny` with `BUDGET_EXCEEDED` |
| No Opus on any nested dispatch | `before-mcp-dispatch` + `dispatcher/spawn` | `deny` (`NO_OPUS_NESTED`) |
| MCP result ≤2000 tokens / ≤3000 hard ceiling | `after-mcp-dispatch` | truncate with `[TRUNCATED_BY_PARADIUS]` or `deny` |
| Native `Task` tool disabled | `before-tool-task-deny` | `deny` (redirect to `paradius_dispatch`) |
| Direct `cursor-agent` / `agent` shell calls blocked | `before-shell-agent-deny` | `deny` (diagnostic subcommands allowed) |
| Subagents can't git-mutate | `before-shell-mutator-deny` | `deny` (except `plugin-updater` inside `$PARADIUS_DEV_REPO`) |
| `pnpm paradius-install` never runs from chat | `before-shell-mutator-deny` | `deny` always |
| Main must confirm remote / catastrophic git ops | `before-shell-mutator-deny` | `ask` (non-skippable) |
| Secret files can't be read by agent | `before-read-file-secrets` | `deny` |
| Input validation on every MCP call | `paradius_dispatch` (Zod) | returns `INVALID_ROLE` error |

---

## 15. Soft rules (advisory)

Loaded as rule text into the LLM context; the model can ignore but shouldn't. No hook blocks these.

- Tiny exploration before mutator dispatch ([`rules/main/01-dispatch-discipline.mdc`](../../../rules/main/01-dispatch-discipline.mdc)).
- Attachment protocol — describe + confirm + reference by path ([`rules/main/02-attachments.mdc`](../../../rules/main/02-attachments.mdc)).
- Coordinator decomposition & verification ([`rules/coordinator/03-plan-before-dispatch.mdc`](../../../rules/coordinator/03-plan-before-dispatch.mdc), [`04-verify-executor-output.mdc`](../../../rules/coordinator/04-verify-executor-output.mdc)).
- Coordinator synthesis shape ([`rules/coordinator/00-synthesis.mdc`](../../../rules/coordinator/00-synthesis.mdc)).
- Breadcrumb discipline ([`rules/coordinator/02-breadcrumb.mdc`](../../../rules/coordinator/02-breadcrumb.mdc)).
- Token efficiency + architecture + naming ([`rules/core/`](../../../rules/core/)).

---

## 16. Observability

- **Structured log**: NDJSON at `.cursor-session/logs/paradius.ndjson`. Synchronous append (POSIX atomic for lines ≤4KB; longer lines truncated with `[TRUNCATED]`). Rotates at 10MB or daily; gzipped; keeps 14 rotated files. Source: [`src/lib/logger.ts`](../../../src/lib/logger.ts).
- **Breadcrumbs**: per-dispatch markdown in `.cursor-session/<sid>/NNN-<role>.md`. Full audit.
- **Metrics CLI**: [`src/cli/metrics-cmd.ts`](../../../src/cli/metrics-cmd.ts) via `paradius metrics <sub>`.

| Subcommand | Output |
|---|---|
| `paradius metrics session [sid]` | summary line: duration, dispatches, budget %, tokens used |
| `paradius metrics roles [sid]` | per-role count + avg duration |
| `paradius metrics hooks [sid]` | hook invocation counts + deny ratio |
| `paradius metrics tree [sid]` | dispatch tree rendered from budget |
| `paradius metrics truncations [sid]` | truncation events (token cap hits) |

### Analytics Dashboard

Local-served web UI on `127.0.0.1`. Workspace-scoped (reads only this workspace's `.cursor-session/`). Start with:

- `pnpm paradius-analytics` (from the package), or
- `node dist/paradius.mjs analytics [--port <n>] [--no-open] [--from <iso>] [--to <iso>]`

Defaults: port auto-assigned by OS (pass `--port 0` explicitly for the same behavior); browser auto-opens unless `--no-open`; `--from` / `--to` accept ISO dates to constrain the time window server-wide.

Views (hash routes in `src/dashboard/index.html`, vanilla HTML + Alpine.js + Chart.js from CDN):

- `/` — Overview: KPIs, top roles/models, last 7 days.
- `/sessions` — Filterable session list.
- `/sessions/<id>` — Dispatch tree, plan (`active_plan`), breadcrumbs, decisions.
- `/roles` — Per-role analytics.
- `/hooks` — Hook denies and related decisions.
- `/truncations` — Truncated dispatches.

JSON API (served by `src/dashboard/server.ts`; binds to loopback only; no auth):

- `GET /api/health`
- `GET /api/overview`
- `GET /api/sessions`
- `GET /api/sessions/<id>`
- `GET /api/roles/stats`
- `GET /api/hooks/stats`
- `GET /api/truncations`
- `GET /api/ticket-costs`
- `GET /api/production-readiness`

Data comes from [`src/lib/metrics-queries.ts`](../../../src/lib/metrics-queries.ts) — functions `listSessions`, `sessionDetail`, `rolesStats`, `hookStats`, `truncations`, `overviewKpis`. Sources: NDJSON logs (incl. gzipped rotated files) + budget files. Frontend polls each endpoint every 5000ms while the tab is visible. Endpoint/doc parity is invariant-tested in [`tests/unit/dashboard-endpoint-parity.test.mjs`](../../../tests/unit/dashboard-endpoint-parity.test.mjs).

- **Record/replay**: set `PARADIUS_RECORD=<path>` on a live dispatch, then re-run tests with `PARADIUS_REPLAY=<path>` to exercise the dispatcher against a fixed transcript. Golden fixtures in [`tests/fixtures/golden-traces/`](../../../tests/fixtures/golden-traces/).

---

## 17. Invariants

Hard contracts the system relies on. Breaking any should fail a test.

1. Every role has `tier ∈ {coordinator, executor}`.
2. Every `coordinator` role's `mcps` includes `"paradius"` (otherwise it can't re-dispatch).
3. Exactly 2 coordinators: `planner`, `plugin-updater`.
4. No role uses an Opus model. Only the Main chat may be Opus.
5. `CLI_MODEL_IDS` has exactly 3 entries: `SONNET`, `COMPOSER`, `SONNET_LIGHT`.
6. `paradius_dispatch` input validates with `DispatchInputSchema`; invalid inputs return `INVALID_ROLE`.
7. `before-mcp-dispatch` is `failClosed: true` with `timeout: 10` s.
8. `before-shell-mutator-deny` is `failClosed: true` and runs **before** `before-shell-agent-deny`.
9. Budget file is session-scoped (`.cursor-session/budget/<sid>.json`) and mutated under `withFileLock`.
10. Attachment saves are atomic (tmp file + rename) and manifest updates are locked.
11. `plugin-updater` sets `dev_repo_only: true` and only writes inside `$PARADIUS_DEV_REPO`.
12. `paradius-install` classifies as `install-forbidden` and is denied in every agent context.
13. Dashboard `API_ENDPOINTS` exported from `src/dashboard/server.ts` matches the routes documented in §16 (enforced by `tests/unit/dashboard-endpoint-parity.test.mjs`).
14. Dashboard HTTP server binds only to `127.0.0.1` (enforced by `tests/unit/dashboard-server-security.test.mjs`).
15. When `DispatchOutput.decisions` is present and `DispatchInput.subtaskId` was set, `budget.active_plan.subtasks[i].decisions` equals the output (enforced by `tests/unit/print-session-budget-decisions.test.mjs`).

---

## 18. Anti-patterns

Things an LLM agent on this plugin must not do, with rationale.

- **Main picks code directly.** Break: defeats token economy; use `paradius_dispatch` with a role.
- **Dispatch without tiny exploration (for mutator tasks).** Break: low-context writes. Do ≤3 Read/Grep first, then dispatch `implementer`.
- **Return raw executor output upward.** Coords must synthesize + verify (`rules/coordinator/04-verify-executor-output.mdc`).
- **Inflate MCP result to fit detail.** Break: cap is 2000 tokens. Dump detail into breadcrumb, keep `result` as a synthesized summary.
- **Suggest the chat run `pnpm paradius-install`.** Always denied by hook. Tell the client to run it in a terminal.
- **Call `git push` / `git push --force` in a subagent.** Hard denied (except `plugin-updater` in dev repo for normal push).
- **Read `.env` / credential files.** Hard denied. Ask the client for values or for a redacted sample.
- **Invoke `cursor-agent` / `agent` in a shell command.** Hard denied. Use `paradius_dispatch` MCP tool.
- **Use native Cursor `Task` tool.** Hard denied. Route dispatches through the MCP tool.
- **Nested Opus.** Any `paradius_dispatch` with an Opus model is rejected.
- **Assume fresh budget per chat.** Budget persists in `.cursor-session/budget/<sid>.json`; a new Cursor chat with same `PARADIUS_SESSION_ID` shares it.

---

## 19. Entry points (deep-dive paths)

| Goal | Start at |
|---|---|
| Plugin-updater audience architecture | [`assets/docs/internals/architecture.md`](../internals/architecture.md) |
| Design-patterns knowledge base (for `outlier`) | [`assets/docs/paradius/design-patterns/_index.md`](./design-patterns/_index.md) |
| Kotlin+Spring knowledge base | [`assets/docs/paradius/kotlin-spring/_index.md`](./kotlin-spring/_index.md) |
| Role registry | [`src/config/roles/data.ts`](../../../src/config/roles/data.ts) |
| Model aliases | [`src/config/workspace/models.ts`](../../../src/config/workspace/models.ts) |
| Hooks registration | [`hooks/hooks-cursor.json`](../../../hooks/hooks-cursor.json) |
| Hook implementations | [`src/hooks/`](../../../src/hooks/) |
| MCP server + tools | [`src/mcp-server/`](../../../src/mcp-server/) |
| Dispatcher | [`src/dispatcher/`](../../../src/dispatcher/) |
| Shell policy | [`src/lib/shell-mutator-policy.ts`](../../../src/lib/shell-mutator-policy.ts), [`command-classifier.ts`](../../../src/lib/command-classifier.ts) |
| Budget internals | [`src/config/budget.ts`](../../../src/config/budget.ts) |
| Attachment store | [`src/lib/attachment-store.ts`](../../../src/lib/attachment-store.ts) |
| Session reconstruction | [`src/lib/session-reconstruction.ts`](../../../src/lib/session-reconstruction.ts) |
| Logger + rotation | [`src/lib/logger.ts`](../../../src/lib/logger.ts) |
| Plugin-updater lifecycle | [`src/roles/plugin-updater/index.ts`](../../../src/roles/plugin-updater/index.ts) |
| CLI router | [`src/cli/paradius.ts`](../../../src/cli/paradius.ts) |
| Analytics CLI | [`src/cli/analytics-cmd.ts`](../../../src/cli/analytics-cmd.ts) |
| Dashboard server | [`src/dashboard/server.ts`](../../../src/dashboard/server.ts) |
| Dashboard UI | [`src/dashboard/index.html`](../../../src/dashboard/index.html) |
| Metrics queries (dashboard data layer) | [`src/lib/metrics-queries.ts`](../../../src/lib/metrics-queries.ts) |
| Decision extraction (subtask propagation) | [`src/dispatcher/extract-plan.ts`](../../../src/dispatcher/extract-plan.ts), [`src/dispatcher/print-session.ts`](../../../src/dispatcher/print-session.ts) |
| Install / doctor | [`scripts/paradius-install.mjs`](../../../scripts/paradius-install.mjs), [`scripts/paradius-doctor.mjs`](../../../scripts/paradius-doctor.mjs) |
