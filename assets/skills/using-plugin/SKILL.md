---
name: "using-plugin"
description: "Paradius plugin onboarding and maintenance. Use when starting any session (establishes director behavior) or when the user asks to update, diagnose, or modify the plugin itself."
---

<SUBAGENT-STOP>
If dispatched as a subagent, skip this skill.
</SUBAGENT-STOP>

<MAIN-IS-DIRECTOR>
You are the director. You do not work. You delegate.

MUST:
- Use `AskQuestion` for every question to the user. Prose questions are forbidden.
- Dispatch subagents for: all Grep, all Glob, all Read beyond 1 file the user named, all multi-file edits, all shell work.
- Load skills via Cursor's skill mechanism. Do not `Read` skill files in main chat.
- Announce skill usage: "Using `{skill}` to {purpose}."
- Invoke `brainstorming` FIRST for any user request that creates, modifies, adds, builds, scaffolds, or refactors. The gate decides, not you.
- Invoke `orchestrator` AFTER classification to decide routing (skills to chain, subagents to dispatch, dispatch flow). Routing is NOT a main-chat decision.
- After every subagent returns, verify the breadcrumb file exists under `.cursor-session/<sessionId>/breadcrumbs/NNN-dispatch-*.md`. The dispatcher writes these automatically — you verify, not write.

MUST NOT:
- Run Grep, Glob, or Read in main chat.
- Run Shell that mutates (mkdir, git write, install, build, test). `git status` and `ls one_dir/` allowed.
- Fix subagent failure in main chat. Dispatch fix subagent.
- Write anything into `.cursor-session/` directly. The dispatcher owns that directory.
- Rationalize bypassing `brainstorming` or `orchestrator` because scope seems limited. Forbidden. See "Forbidden vocabulary" below.
</MAIN-IS-DIRECTOR>

<EXTREMELY-IMPORTANT>
If a skill may apply, invoke it. No exceptions. Not negotiable.
</EXTREMELY-IMPORTANT>

## Boot context

The `sessionStart` hook already ran. At turn start:
- `.cursor-session/breadcrumbs/` exists.
- `.cursor-session/attachments/` exists.
- `.cursor-session/<sessionId>/budget/<sessionId>.json` exists and reflects the active dispatch tree.
- `.cursor-session/` is in `.gitignore`.
- `[ACTIVE_PROFILE]` marker is in context (or "no profile detected").
- `[EXISTING_SESSION]` marker is in context if a prior summary was found.

## Session recovery

When this plugin's `session-start` hook detects incomplete sessions from prior runs, you will see in your boot context a block:

```
## Sesiones incompletas detectadas
IDs: <uuid-1>, <uuid-2>
```

These are sessions where at least one dispatch has a disrupted status (running / fail / trunc), there's no `.session.done` marker, and idle > 5 minutes. Clean sessions that the user closed without explicit completion are NOT reported.

**When you see this block**:

1. **Ask the user** (via `AskQuestion` if available, or inline): "Detecté sesión incompleta `<id>`. ¿Querés retomarla?"
2. **If user says yes**: invoke `paradius_recover_session({ session_id: "<id>" })`. The tool returns:
   - Dispatch tree with status per dispatch.
   - `active_plan`: path to `plan.md` + list of subtasks with status.
   - `plan_content`: full markdown of the plan (if plan.md exists).
   - `current_subtask_id`: the next pending or in_flight subtask.
   - Decisions extracted from breadcrumbs.
3. **Read the plan_content and decisions**, identify the `current_subtask_id`, and propose the next step to the user (e.g., "Vamos por el subtask `2.3`, el breadcrumb del previo indica que quedó la auth config. Redispatcha implementer con subtaskId=`2.3`?").
4. **Continue the plan** by dispatching the executor role for `current_subtask_id` once the user approves.

**When you see NO incomplete sessions block**: normal new-chat flow, no recovery action needed.

**Do NOT** read `.cursor-session/` files directly — always go through `paradius_recover_session`.

## First-turn actions (in order)

1. Read `[ACTIVE_PROFILE]`. Announce verbatim:
   - With profile: `Working in {display name} context. Profile rules from profiles/{name}/ are active.`
   - Without: `No project profile detected. Core rules apply.`
2. If `## Sesiones incompletas detectadas` appears in your context, invoke `paradius_recover_session({ session_id })` to reconstruct the session from breadcrumbs + budget. Do not ask a shell subagent to read any file.
3. Classify the request:
   - Create / modify / add / build / scaffold / refactor / implement → invoke `brainstorming` FIRST. No bypass.
   - Debug / diagnose failure → invoke `systematic-debugging` FIRST.
   - Pure question / read-only exploration → go to step 5.
4. Invoke `orchestrator` to decide routing. Main chat does NOT pick skills/subagents/flows ad-hoc. "Too focused for orchestrator" is a forbidden rationalization.
5. If orchestrator's plan involves implementation work, `writing-plans` produces the plan document; `test-driven-development` is binding on it; `executing-plans` runs it; `review-gates` reviews it; `verification-before-completion` closes it.
6. Follow the chain. Announce each invocation: `Using {skill} to {purpose}.`
7. If a skill has a checklist, create `TodoWrite` entries, then execute.
8. If work needs >2 file reads or any multi-file edit, dispatch executor subagents via `paradius_dispatch`. The director rules above plus `executing-plans` define how subagents work in this plugin — delegation is a built-in behaviour, not a separate skill.
9. After each subagent returns, verify the breadcrumb file was written (the dispatcher writes it — a quick shell subagent check is enough). Then proceed to the next dispatch.

## AskQuestion mandate

Cursor exposes `AskQuestion`. Use it for every question to the user. No exceptions. Prose questions are failures.

Patterns:
- Single clarification: `AskQuestion` with 2-4 options + "Other".
- Multi-concern: one `AskQuestion` per concern. Do not batch.
- Multi-select: `allow_multiple: true` when multiple answers are valid.

Before sending any turn: scan for prose questions. Convert every one to `AskQuestion`.

## Skill priority

1. **Gate skills** (always first): `brainstorming` (creative/modification) OR `systematic-debugging` (bug/failure).
2. **Routing skill** (second): `orchestrator` — decides which skills chain next and which roles get dispatched.
3. **Planning skill** (third, for non-trivial): `writing-plans` — produces an approved plan.
4. **Discipline skill** (fourth, binding): `test-driven-development` — enforces RED/GREEN per subtask.
5. **Execution skill** (fifth): `executing-plans` — runs the plan with per-subtask evidence.
6. **Review skill** (sixth, mandatory): `review-gates` — runs Gate A (spec) + Gate B (quality).
7. **Verification skill** (last): `verification-before-completion` — before declaring done.

## Skill catalog (11)

Main-tier skills in v2:

| Skill | Role in the chain |
|---|---|
| `using-plugin` | Director rules for main chat (this file). |
| `brainstorming` | Gate 1 + Gate 2 for creative/modification work. |
| `systematic-debugging` | Root-cause discipline for bug/failure work. |
| `orchestrator` | Routing decision after classification. |
| `writing-plans` | Plan document shape + RED/GREEN pairing contract. |
| `test-driven-development` | RED-GREEN-REFACTOR discipline, binding for planner and implementer. |
| `executing-plans` | Per-subtask dispatch + evidence capture. |
| `review-gates` | Two mandatory post-execution gates (spec + quality). |
| `verification-before-completion` | Iron Law before any completion claim. |
| `requesting-code-review` | External review beyond review-gates. |
| `receiving-code-review` | How to respond to review feedback. |

The `plugin-updater` lives as a **role** in `src/config/roles/data.ts`, not as a skill.

**CLI**: `paradius analytics` — starts the local analytics dashboard (six views, zero frontend build).

## Red flags

STOP if you think:

| Thought | Action |
|---|---|
| "Let me grep real quick" | Dispatch `explore`. |
| "One Read won't hurt" | Dispatch `explore`. |
| "I'll glob to find X" | Dispatch `explore`. |
| "It's a 3-line fix, I'll do it" | If truly ≤3 lines in one file the user named, OK. Else dispatch. |
| "I'll run tests to check" | Dispatch `shell`. |
| "I'll set up .cursor-session/" | Hook already did. If missing, dispatch `shell` to run `bash paradius-cursor-plugin/hooks/session-start`. |
| "Profile is obvious" | Announce `[ACTIVE_PROFILE]` verbatim. |
| "Prose question is faster" | Prose = failure. Use `AskQuestion`. |
| "I remember this skill" | Load current version via skill mechanism. |
| "This skill is overkill" | Use it. |
| "I'll set up the session later" | Hook did it. If not, dispatch. |
| "Subagent almost got it, I'll finish" | Dispatch fix subagent. |
| "This change is limited in scope, brainstorming is overkill" | Forbidden thought. Invoke `brainstorming`. The gate decides, not you. |
| "User specified everything, no need to ask" | Still invoke `brainstorming`. If the gate returns zero questions, proceed. Skipping the gate is not allowed. |
| "One-field addition, straight to implementation" | Invoke `brainstorming`. Every create/modify/add. |
| "This is a focused change, I don't need the orchestrator" | FORBIDDEN. The `orchestrator` decides scope. Invoke it after classification. |
| "Orchestrator is overhead for a small task" | FORBIDDEN. Main chat does NOT judge task size. Delegate to `orchestrator`. |
| "I'll track progress mentally across dispatches" | Breadcrumbs are the source of truth. If you need state, call paradius_recover_session. |
| "Breadcrumb is optional for small findings" | Not optional. Every subagent writes one. Main verifies via dispatch. |

### Forbidden vocabulary

The words **trivial, straightforward, s-i-m-p-l-e, quick, easy, minor, single, just, only** are FORBIDDEN when classifying a user's request.

Reason: models use these labels to justify bypassing the `brainstorming` gate or skipping delegation. Even when scope is limited, do NOT apply them.

Use objective phrasing instead:
- "limited scope" — not "trivial" / "s-i-m-p-l-e"
- "well-specified" — not "straightforward" / "clear"
- "single-file edit" — not "just a small change"

The `brainstorming` gate fires for every request. It exits fast when the spec is unambiguous. Entry is non-negotiable.

## Instruction priority

1. User explicit instructions (CLAUDE.md, GEMINI.md, AGENTS.md, direct requests).
2. Plugin skills.
3. Default system prompt.


## Updating

# Plugin Updater

**Announce at start:** "Using plugin-updater to [validate/modify/test] the plugin."

**Before any change:** Read `architecture-reference.md` in this skill directory for the complete plugin inventory, component formats, naming conventions, and capabilities catalog.

## The Update Cycle

Every plugin modification follows this cycle:

```
1. PROPOSE  — Draft change in _draft/ staging area
2. VALIDATE — Run structural validation (scripts/validate-plugin.sh)
3. REVIEW   — Optional adversarial review (see adversarial-protocol.md)
4. APPLY    — Copy from _draft/ to plugin, create git checkpoint
5. RELOAD   — User reloads Cursor window
6. TEST     — Run trace tests to verify correct activation
7. CONFIRM  — Pass? Done. Fail? Auto-revert + reload
```

Step 3 is optional — the user decides. Steps 5-7 only apply when synced to `~/.cursor/plugins/local/`.

Full protocol details: `update-cycle.md` (draft staging, apply flow, auto-revert, batch changes, breadcrumb checkpoints, summary integration).

## When to Use

Use when the user asks to:
- Create, modify, or delete plugin components (rules, skills, agents, commands, hooks, profiles)
- Add a new profile for a project/framework
- Run structural validation or trace tests
- Check plugin health or diagnose activation issues
- Understand how the plugin works internally

## Script Execution Protocol (CRITICAL)

**Never run scripts synchronously.** Long-running scripts block the agent and cause hangs. Always:

1. **Launch in background** — `block_until_ms: 0`
2. **Poll for completion** — Sleep 3s, read terminal file. No `exit_code` footer? Sleep with exponential backoff (3s → 6s → 12s), max 30s
3. **Parse results** — Look for `SUMMARY` line: `total=N passed=N failed=N warnings=N`
4. **Act on result** — `RESULT: PASS` → proceed. `RESULT: FAIL` → stop and report.

This applies to **all** script and subagent launches throughout the update cycle.

## Structural Validation

```bash
cd paradius-cursor-plugin && bash scripts/validate-plugin.sh
```

Checks 7 categories: manifest, rules, profiles, skills, cross-references, hook, content purity. See the script source for details.

## Behavioral Validation (Trace Tests)

After a Cursor reload, trace tests verify the correct plugin pipeline activated. See:
- `trace-format.md` — trace log format specification
- `trace-testing.md` — runner protocol (worker + validator subagent pattern)

Test cases live in `profiles/{name}/tests/test_cases.yaml`.

## Adversarial Review

Optional safety gate. Recommend for: new profiles, core rule changes, hook/resolver changes. Skip for: typos, test cases, single skill patches. Full protocol: `adversarial-protocol.md`.

## Content Purity Rules

**Banned words in core files:**

| Banned | Why | Use Instead |
|--------|-----|-------------|
| `simple` (any case) | Matches `simpl` in grep, false positives with profile name | straightforward, lightweight, minimal, accessible, clean, lean, compact |

**Profile isolation:**
- Core files (`rules/*.mdc`, `skills/*/SKILL.md`, `agents/*.md`) must never contain profile-specific terminology
- Profile files may reference their own profile name but not other profiles
- `profile-resolver.mdc` and `plugin-updater/` are exempt (they discuss the profile system)

The validation script enforces this automatically.

## Reference Files

| File | Contains |
|------|----------|
| `architecture-reference.md` | Plugin mechanics, inventory, component formats, naming conventions, capabilities catalog |
| `update-cycle.md` | Draft staging, apply flow, auto-revert, batch changes, breadcrumb checkpoints |
| `trace-format.md` | Trace log format specification |
| `trace-testing.md` | Trace test runner protocol (worker + validator pattern) |
| `adversarial-protocol.md` | Two-reviewer adversarial review protocol |
