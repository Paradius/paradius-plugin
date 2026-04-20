# Paradius plugin — overview

> Single reference, optimized for LLM readers. Dense tables, exact paths, no prose filler.
> Lives at `assets/docs/paradius/OVERVIEW.md` in the dev repo; auto-synced to `<workspace>/.cursor/docs/paradius/OVERVIEW.md` on every `sessionStart`.
> Paired with [`internals/architecture.md`](../internals/architecture.md) (plugin-updater audience).

---

## 1. Identity

- **What**: Cursor plugin that imposes a deterministic 3-tier LLM runtime on top of a normal Cursor chat.
- **Why**: Cursor native can't enforce "Main never picks code", "executor never runs Opus", "dispatch budget respected", "MCP result stays small". Paradius enforces via hooks (fail-closed) + rules (soft).
- **How**: `sessionStart` hook injects main rules + docs-sync; MCP server (`paradius_dispatch`) spawns `cursor-agent --print` subagents per role; hooks gate every tool call; breadcrumbs + NDJSON log capture audit.
- **Audience**: Gabriel (main chat, Opus-tier) + other AI assistants operating against the same workspace.
- **Status**: v2 alpha (`PLUGIN_VERSION = "2.0.0-alpha.0"`).

---

## 2. Mental model

```mermaid
flowchart TD
  client[Client human] -- prompts --> main[Main chat / Gabriel / Opus 4.7]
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

| Tier | Who | Model alias | Model id | Allowed | Forbidden | Result cap |
|---|---|---|---|---|---|---|
| `main` | Gabriel (this chat) | — (Opus implicit) | — | think, plan, talk to client, `AskQuestion`, ≤3 tiny Read/Grep before mutator dispatch, dispatch | pick code, `Task` tool, `cursor-agent` shell, nested in ROLES table | — |
| `coordinator` | Pedrito (`planner`, `plugin-updater`) | `SONNET` | `claude-4.6-sonnet-medium-thinking` | decompose, dispatch execs, dispatch other coords (divide+conquer), synthesize | pick code directly, read docs directly (delegate), be Opus | ≤2000 tokens |
| `executor` | Interno (16 roles) | `COMPOSER` (default) / `SONNET` (heavy) | `composer-2` / `claude-4.6-sonnet-medium-thinking` | read, write, run tests, investigate ONE atomic task | dispatch other roles, be Opus | ≤2000 tokens |

- No depth cap on nested dispatch. Only invariant: no Opus downstream of Main.
- Model roster hard-coded in [`src/config/workspace/models.ts`](../../../src/config/workspace/models.ts). `SONNET_LIGHT` (`claude-4.5-sonnet-thinking`) is the only fallback.

---

## 4. Components inventory

| Kind | Count | Path | Consumed by |
|---|---|---|---|
| Core rules (always load) | 6 | [`assets/rules/core/`](../../rules/core/) | all tiers |
| Main rules | 3 | [`assets/rules/main/`](../../rules/main/) | Main only, injected by `sessionStart` |
| Coordinator rules | 5 | [`assets/rules/coordinator/`](../../rules/coordinator/) | coordinators, injected by dispatcher |
| Profile rules (flutter / simpl) | 8 + 13 | [`assets/rules/flutter/`](../../rules/flutter/), [`assets/rules/simpl/`](../../rules/simpl/) | Flutter roles with capability tokens |
| Profile rules (kotlin + kotlin-simpl + spring + simpl-spring) | 6 + 4 + 8 + 6 | [`assets/rules/kotlin/`](../../rules/kotlin/), [`assets/rules/kotlin-simpl/`](../../rules/kotlin-simpl/), [`assets/rules/spring/`](../../rules/spring/), [`assets/rules/simpl-spring/`](../../rules/simpl-spring/) | Kotlin-Spring roles; `kotlin-simpl/` co-loads when `simpl-spring` capability active (`CAPABILITY_SIBLINGS` in `src/lib/rule-loader.ts`) |
| Internals docs | 1+ | [`assets/docs/internals/`](../internals/) | `plugin-updater` role only |
| Shared docs | this + `design-patterns/` (22 patterns + `_index.md`) + `kotlin-spring/` (9 mini-guides + `_index.md` + `OVERVIEW.md`) + profile docs | [`assets/docs/paradius/`](./) | all tiers (auto-synced to workspace) |
| Skills | 11 | [`assets/skills/`](../../skills/) | Main chat |
| Hooks | 8 | [`src/hooks/`](../../../src/hooks/) + [`hooks.json`](../../../hooks.json) | Cursor runtime |
| MCP tools | 3 | [`src/mcp-server/tools/`](../../../src/mcp-server/tools/) | Main + coordinators |
| Roles | 23 | [`src/config/roles/data.ts`](../../../src/config/roles/data.ts) | dispatcher |
| CLIs | `paradius` (`recover` / `metrics` / `analytics`), `paradius-attach`, `paradius-install`, `paradius-doctor` | [`src/cli/`](../../../src/cli/), [`src/bin/`](../../../src/bin/), [`scripts/`](../../../scripts/) | human + plugin-updater |
| Analytics dashboard | 1 server + 1 static HTML | [`src/dashboard/server.ts`](../../../src/dashboard/server.ts), [`src/dashboard/index.html`](../../../src/dashboard/index.html) | human (local browser on `127.0.0.1`) |

---

## 5. Roles catalog

Source of truth: [`src/config/roles/data.ts`](../../../src/config/roles/data.ts). Tier + model are contractual.

### Coordinators (2)

| Role | Model | MCPs | Purpose |
|---|---|---|---|
| `planner` | SONNET | `paradius` | Generic coordinator: decomposes tasks, dispatches executors, returns synthesized plan/result. Default coord when Main needs help thinking. |
| `plugin-updater` | SONNET | `paradius`, `context7` | Special coordinator with sandbox→validate→commit→push lifecycle over `$PARADIUS_DEV_REPO`. Only role allowed to mutate the plugin itself. `dev_repo_only: true`. |

### Executors — read-only / investigate (9)

| Role | Model | MCPs | Rules | Purpose |
|---|---|---|---|---|
| `explore` | COMPOSER | — | core | Map codebase, list files, skim structure. `strict-read-only`. |
| `verifier` | COMPOSER | — | core | Verify acceptance criteria against evidence. `standard`. |
| `code-reviewer` | COMPOSER | — | core + flutter? + simpl? | Audit diffs/files; no writes. |
| `objective-reviewer` | COMPOSER | — | core + flutter? | Pattern/convention compliance audit. |
| `docs-researcher` | COMPOSER | `context7` | core | Fetch external library docs via Context7 MCP. |
| `analogy-builder` | COMPOSER | — | — | Real-world parallels for tech concepts. |
| `structured-explainer` | COMPOSER | — | — | Progressive decomposition of concepts. |
| `outlier` | SONNET | `context7` | core | Out-of-the-box brainstorming partner de Gabriel. Lee 22 mini-guías de design patterns (refactoring.guru). Propone perspectivas de categorías distintas + "outlier take" (ángulo no-clásico). Cita pattern + trade-off + límite. |
| `flutter-code-reviewer` | COMPOSER | — | core + flutter | Flutter-specific review. |

### Executors — modify / reason (8)

| Role | Model | MCPs | Rules | Purpose |
|---|---|---|---|---|
| `perspective-architect` | SONNET | — | core + flutter? + simpl? | Design implementation plan for a specific scope. |
| `implementer` | SONNET | `dart?`, `figma?` | core + flutter? + simpl? | Writes code per a plan. `max_dispatches_per_session: 20`. |
| `enforcer` | SONNET | — | core + flutter? + simpl? | Challenges a plan for shortcuts / debt / rule violations. |
| `adversarial-attacker` | SONNET | — | core | Constructs failure scenarios to stress-test. |
| `flutter-app-builder` | SONNET | `dart`, `figma?` | core + flutter + simpl? | Full Flutter feature implementation. |
| `flutter-test-writer` | SONNET | `dart` | core + flutter? + simpl? | Writes Dart/Flutter tests. |
| `flutter-mobile-release-manager` | SONNET | `dart` | core + flutter | Prepares Android/iOS release. |
| `plugin-architect` | SONNET | — | core | Designs components for a new Cursor plugin. |

### Executors — Kotlin+Spring (4)

| Role | Model | MCPs | Rules | Purpose |
|---|---|---|---|---|
| `kotlin-spring-app-builder` | SONNET | `context7`, `paradius?` | core + kotlin + spring + simpl-spring? | Implements features in Spring Boot apps (`sss`/`rgz`/`rgado` shape) and adds adapters/ports in `simpl-spring-*` libs. Mirrors `flutter-app-builder`. `max_dispatches_per_session: 20`. |
| `kotlin-spring-code-reviewer` | COMPOSER | — | core + kotlin + spring + simpl-spring? | Reads diffs against Konsist conventions + rule profiles. Flags MVC→WebFlux introductions, MockK intrusions, raw `KafkaTemplate` in services. `strict-read-only`. |
| `kotlin-spring-test-writer` | SONNET | `context7?` | core + kotlin + spring? + simpl-spring? | Writes JUnit 5 + Mockito + AssertJ + Konsist tests; integrates Testcontainers. `spring?` allows testing pure-Kotlin libs. |
| `kotlin-spring-release-manager` | SONNET | `context7?` | core + kotlin + spring + simpl-spring? | JVM analog of mobile release manager. Drives `git-semver-plugin` 0.14.0, `springBoot.buildInfo`, Maven publish, `USE_LOCAL_LIBS` toggle. No app-store flow. |

- Knowledge-docs pool: [`assets/docs/paradius/kotlin-spring/`](../kotlin-spring/) — 10 mini-guides cited by the roles.
- `kotlin/` is canonical (Effective Kotlin); `kotlin-simpl/` is observational (SIMPL Kotlin dialect) and auto-loads whenever `simpl-spring` capability is active.

- Tokens ending in `?` (e.g. `flutter?`, `simpl?`) mean capability-conditional: loaded iff the workspace profile matches.
- `permission_policy` defaults to `standard`; `strict-read-only` enforces no writes at hook level.

---

## 6. Skills catalog (Main only)

Source: [`assets/skills/*/SKILL.md`](../../skills/). Discovered by Cursor, invoked when user intent matches.

| Skill | Use when |
|---|---|
| [`using-plugin`](../../skills/using-plugin/SKILL.md) | Start of any session — establishes director behavior. |
| [`orchestrator`](../../skills/orchestrator/SKILL.md) | Route incoming task: classify as inline / dispatch-planner / dispatch-executor / execute-plan. |
| [`brainstorming`](../../skills/brainstorming/SKILL.md) | Before any creative work — gates understanding via `AskQuestion`. May auto-dispatch `outlier` at end of divergence. |
| [`writing-plans`](../../skills/writing-plans/SKILL.md) | Multi-step task with spec — decide inline plan vs dispatch `planner`. Enforces RED/GREEN pairing for implementation subtasks. |
| [`test-driven-development`](../../skills/test-driven-development/SKILL.md) | Any implementation task — RED test first, GREEN implementation second. `HARD-GATE`; `FORBIDDEN-VOCABULARY`. Companion: `testing-anti-patterns.md`. |
| [`executing-plans`](../../skills/executing-plans/SKILL.md) | Approved plan ready to execute — dispatches subtasks in order; `HARD-GATE` on out-of-order execution. |
| [`systematic-debugging`](../../skills/systematic-debugging/SKILL.md) | Any bug / test failure / unexpected behavior before fixes. |
| [`review-gates`](../../skills/review-gates/SKILL.md) | After execution — Gate A (spec compliance) + Gate B (code quality). Both must pass before `verification-before-completion`. `HARD-GATE`. |
| [`verification-before-completion`](../../skills/verification-before-completion/SKILL.md) | Before claiming done / committing / PR — evidence before assertions. Downstream of `review-gates`. |
| [`requesting-code-review`](../../skills/requesting-code-review/SKILL.md) | Major feature complete, before merge. |
| [`receiving-code-review`](../../skills/receiving-code-review/SKILL.md) | Review feedback arrives — audit before applying. |

Planning + verification disciplines also live as **coordinator rules** ([`03-plan-before-dispatch.mdc`](../../rules/coordinator/03-plan-before-dispatch.mdc), [`04-verify-executor-output.mdc`](../../rules/coordinator/04-verify-executor-output.mdc)) so they enforce at the middle tier too.

Execution loop (`orchestrator → writing-plans → test-driven-development → executing-plans → review-gates → verification-before-completion`) has an invariant integration test at [`tests/unit/execution-loop-integration.test.mjs`](../../../tests/unit/execution-loop-integration.test.mjs) verifying gates fail when they should.

---

## 7. Hooks catalog

Source: [`hooks.json`](../../../hooks.json) + [`src/hooks/`](../../../src/hooks/). All `failClosed: true` unless noted.

| Event | Hook file | Matcher | Enforces | Decision |
|---|---|---|---|---|
| `sessionStart` | `session-start.ts` | — | Load main rules, sync docs, purge old attachments, report budget, detect stale sessions, export env | `env` + `additional_context` |
| `preToolUse` | `pre-tool-task-deny.ts` | `Task` | Block native `Task` tool; force dispatch via MCP | `deny` always |
| `beforeMCPExecution` | `before-mcp-dispatch.ts` | `paradius_dispatch` | Role valid, no-Opus-nested, budget OK, intent gate (read→allow, modify→ask/state) | `allow` / `ask` / `deny` |
| `afterMCPExecution` | `after-mcp-dispatch.ts` | `paradius_dispatch` | Token cap: ≤2000 soft / ≤3000 hard ceiling → truncate or fail; append `[PARADIUS_STATUS]` block | passthrough / mutate output / `deny` |
| `beforeShellExecution` | `before-shell-mutator-deny.ts` | — | Classify shell cmd (safe/mutator-local/mutator-remote/catastrophic/install-forbidden), apply policy | `allow` / `ask` / `deny` |
| `beforeShellExecution` | `before-shell-agent-deny.ts` | `(^\|\\s\|/)(cursor-agent\|agent)(\\s\|$)` | Block direct `agent` / `cursor-agent` CLI; allow diagnostic subcommands | `deny` or passthrough |
| `beforeReadFile` | `before-read-file-secrets.ts` | `\\.env$\|\\.env\\.[^./]+$\|credentials\|\\.key$\|\\.pem$\|id_rsa\|id_dsa\|secrets\\.json` | Protect secrets from agent reads | `deny` |
| `preCompact` | `pre-compact-warn.ts` | — | Warn before Cursor compacts context (non-fail) | advisory |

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

### `paradius_dispatch`

```ts
input  { role: string; task: string; context?: string[]; profile?: "simpl"|"core"; timeout_ms?: number; subtaskId?: string }
output {
  ok: boolean; result: string; session_id: string; duration_ms: number;
  usage: { input: number; output: number; cacheRead: number };
  tool_calls: number; breadcrumb_path: string;
  plan?:      { path: string; subtasks: { id: string; title: string }[] };   // planner only
  decisions?: string[];                                                       // any role (auto-extracted from assistant output)
  error?: { code: "AUTH_ERROR"|"NETWORK_ERROR"|"TIMEOUT"|"BUDGET_EXCEEDED"|"CANCELLED"|"INVALID_ROLE"|"ACP_ERROR"|"UNKNOWN"; message: string }
}
```

Runs the role's configured model via `cursor-agent --print --model <id>` under subagent env (`PARADIUS_SUBAGENT_SESSION=1`, `PARADIUS_SUBAGENT_ROLE=<role>`, `PARADIUS_PARENT_DISPATCH_ID=<id>`, `PARADIUS_SUBTASK_ID=<id>`). Gated by `before-mcp-dispatch` hook; output capped by `after-mcp-dispatch` hook. `decisions` are parsed from a fenced `paradius-decisions` JSON block in the assistant output by `tryParseDecisionsFromAssistantText` ([`src/dispatcher/extract-plan.ts`](../../../src/dispatcher/extract-plan.ts)); when present they're propagated to the breadcrumb and (if `subtaskId` was set) to `budget.active_plan.subtasks[i].decisions`.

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
  participant Main as Main (Gabriel)
  participant Hook as beforeMCP hook
  participant MCP as paradius_dispatch
  participant Disp as dispatcher/session
  participant Exec as cursor-agent (role)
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
  participant Git as git (dev repo)
  participant Pnpm as pnpm (dev repo)
  participant Client

  Main->>MCP: paradius_dispatch({role:"plugin-updater", task:"add X"})
  MCP->>PU: spawn coord (SONNET)
  PU->>Git: ensureDevRepo (clone or pull --ff-only)
  PU->>Git: stash push (safe state)
  PU->>PU: dispatch executors for code writes (in $PARADIUS_DEV_REPO only)
  PU->>Pnpm: pnpm test + pnpm build + pnpm doctor
  alt validation fails
    PU-->>Main: {ok:false, "stash remains; inspect git stash list"}
  else validation green
    PU->>Git: commit (message with session/dispatch id)
    PU->>Git: push origin main
    PU-->>Main: {ok:true, "SHA <sha> pushed. Client action: run 'cd $PARADIUS_DEV_REPO && pnpm paradius-install' in terminal"}
    Main->>Client: relay instruction (never executes install from chat — hook denies)
    Client->>Client: runs `pnpm paradius-install` manually
  end
```

- Only the `plugin-updater` role (subagent) is allowed to mutate inside `$PARADIUS_DEV_REPO`. All other subagent git mutators are denied.
- `paradius-install` (promotion dev → installed) is **always denied from chat**. Client must run it in a real terminal.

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
  Hook->>FS: detectIncompleteSessions (no .session.done + running/fail/trunc dispatches + idle>5min)
  Hook-->>Main: additional_context "Sesiones incompletas: <ids>"
  Main->>Client: offer to recover
  Client->>Main: "yes, recover <id>"
  Main->>Rec: paradius_recover_session({session_id:"<id>"})
  Rec->>FS: read budget/<id>.json (incl. active_plan) + <id>/*.md (incl. subtaskId + decisions)
  Rec->>Rec: buildTree(dispatches) + resolve currentSubtaskId (next in_flight|pending)
  Rec-->>Main: {ok:true, summary_markdown, structured{active_plan, currentSubtaskId, …}}
  Main->>Client: present summary + propose continuation from currentSubtaskId
  Note over Main,Done: On clean completion (Gate A+B pass)
  Main->>Done: paradius_session_complete({session_id, outcome:"gates-passed"})
  Done->>FS: atomic write .session.done
```

- **Plan tracking** (session-recovery refactor waves 1–4 + gap-fix doc 15): `budget.json` carries `active_plan { path, planner_dispatch_id, subtasks: [{id, title, status, breadcrumb_path, decisions}] }`. Planner output includes `plan{path, subtasks}`; dispatcher populates budget. Executors receive `subtaskId` via `DispatchInput`; when they emit a `paradius-decisions` JSON block, `print-session.ts` auto-extracts it, writes it into the breadcrumb body, mirrors it into `budget.active_plan.subtasks[i].decisions`, and surfaces it on `DispatchOutput.decisions`.
- **Clean vs dirty exit**: a session with a `.session.done` marker is *never* reported incomplete. A session without the marker is only reported if it also has `running`/`fail`/`trunc` dispatches (so an empty or cleanly-finished-but-unmarked session is left alone).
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

| Env var | Set by | Meaning | Default |
|---|---|---|---|
| `PARADIUS_SESSION_ID` | `sessionStart` hook | Stable id for this Cursor session | `sess-<ts36>` |
| `PARADIUS_CWD` | manual / tests | Override workspace root | `process.cwd()` |
| `PARADIUS_PLUGIN_VERSION` | `sessionStart` | Informational | `2.0.0-alpha.0` |
| `PARADIUS_BUDGET_PATH` | `sessionStart` | Path to budget JSON | `.cursor-session/budget/<sid>.json` |
| `PARADIUS_DOCS_PATH` | `sessionStart` | Where docs were synced | `.cursor/docs/paradius` |
| `PARADIUS_SUBAGENT_SESSION` | `dispatcher/session` | `"1"` inside a spawned role | unset in Main |
| `PARADIUS_SUBAGENT_ROLE` | dispatcher | Role name of current subagent | unset |
| `PARADIUS_SUBAGENT_PARENT_SESSION` | dispatcher | Parent session id | unset |
| `PARADIUS_SUBAGENT_DISPATCH_ID` | dispatcher | This dispatch's id | unset |
| `PARADIUS_PARENT_DISPATCH_ID` | dispatcher | Parent dispatch id (for nested) | unset |
| `PARADIUS_GATE_MODE` | config | `"state"` → honor `askq-state.json`; `"ask"` (default) → always prompt | `ask` |
| `PARADIUS_DEV_REPO` | client shell | Path to dev repo clone | `~/.paradius/dev-repo` |
| `PARADIUS_UPSTREAM_URL` | client shell | Git upstream | `git@github.com:Paradius/paradius-plugin.git` |
| `PARADIUS_RECORD` | tests | Write JSON stream transcript to this path | unset |
| `PARADIUS_REPLAY` | tests | Replay transcript from this path | unset |
| `PARADIUS_TEST_NDJSON_MAX_BYTES` | tests | Override log rotate size | `10485760` |
| `ACTIVE_PROFILE` | `sessionStart` | Detected profile (`simpl` / `core`) | detected |

---

## 14. Hard enforcement (no bypass)

Enforced by hooks; fail-closed; an agent cannot argue past these.

| Rule | Hook | Effect on violation |
|---|---|---|
| Dispatch budget cap (default 10 / session, role limits) | `before-mcp-dispatch` | `deny` with `BUDGET_EXCEEDED` |
| No Opus on any nested dispatch | `before-mcp-dispatch` + `dispatcher/spawn` | `deny` (`NO_OPUS_NESTED`) |
| MCP result ≤2000 tokens / ≤3000 hard ceiling | `after-mcp-dispatch` | truncate with `[TRUNCATED_BY_PARADIUS]` or `deny` |
| Native `Task` tool disabled | `pre-tool-task-deny` | `deny` (redirect to `paradius_dispatch`) |
| Direct `cursor-agent` / `agent` shell calls blocked | `before-shell-agent-deny` | `deny` (diagnostic subcommands allowed) |
| Subagents can't git-mutate | `before-shell-mutator-deny` | `deny` (except `plugin-updater` inside `$PARADIUS_DEV_REPO`) |
| `pnpm paradius-install` never runs from chat | `before-shell-mutator-deny` | `deny` always |
| Main must confirm remote / catastrophic git ops | `before-shell-mutator-deny` | `ask` (non-skippable) |
| Secret files can't be read by agent | `before-read-file-secrets` | `deny` |
| Input validation on every MCP call | `paradius_dispatch` (Zod) | returns `INVALID_ROLE` error |

---

## 15. Soft rules (advisory)

Loaded as rule text into the LLM context; the model can ignore but shouldn't. No hook blocks these.

- Tiny exploration before mutator dispatch ([`rules/main/01-dispatch-discipline.mdc`](../../rules/main/01-dispatch-discipline.mdc)).
- Attachment protocol — describe + confirm + reference by path ([`rules/main/02-attachments.mdc`](../../rules/main/02-attachments.mdc)).
- Coordinator decomposition & verification ([`rules/coordinator/03-plan-before-dispatch.mdc`](../../rules/coordinator/03-plan-before-dispatch.mdc), [`04-verify-executor-output.mdc`](../../rules/coordinator/04-verify-executor-output.mdc)).
- Coordinator synthesis shape ([`rules/coordinator/00-synthesis.mdc`](../../rules/coordinator/00-synthesis.mdc)).
- Breadcrumb discipline ([`rules/coordinator/02-breadcrumb.mdc`](../../rules/coordinator/02-breadcrumb.mdc)).
- Token efficiency + architecture + naming ([`rules/core/`](../../rules/core/)).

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

- `pnpm paradius:analytics` (from the package), or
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
| Hooks registration | [`hooks.json`](../../../hooks.json) |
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
