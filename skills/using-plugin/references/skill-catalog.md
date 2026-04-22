# Skill priority

1. **Gate skills** (always first): `brainstorming` (creative/modification) OR `systematic-debugging` (bug/failure).
2. **Routing skill** (second): `orchestrator` — decides which skills chain next and which roles get dispatched.
3. **Planning skill** (third, for non-trivial): `writing-plans` — produces an approved plan.
4. **Discipline skill** (fourth, binding): `test-driven-development` — enforces RED/GREEN per subtask.
5. **Execution skill** (fifth): `executing-plans` — runs the plan with per-subtask evidence.
6. **Review skill** (sixth, mandatory): `review-gates` — runs Gate A (spec) + Gate B (quality).
7. **Verification skill** (last): `verification-before-completion` — before declaring done.

# Skill catalog (11)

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

# Role catalog (do NOT grep the filesystem to find roles)

Source of truth: `src/config/roles/data.ts` (dev) / `dist/config/roles/data.mjs` (installed). Role prompt bodies: `agents/<role>.md`. There is **no** `roles/` directory at the plugin root — stop looking for one.

## Tiers

- **executor** — single-shot worker. Loads `core/` + `executor/` rules (+ capability/profile). Output capped at ~2000 tokens.
- **coordinator** — re-dispatches nested roles. Loads `core/` + `coordinator/` rules. Same output cap.

## Permission policies (from `src/dispatcher/permissions.ts`)

| Policy | Cursor mode | File writes | Shell |
|---|---|---|---|
| `strict-read-only` | `plan` | blocked | **allowed** (read-only commands filtered by `before-shell-mutator-deny` hook) |
| `standard` | `plan` | blocked | allowed (same filter) |
| `permissive` | `agent` | allowed | allowed |
| (unset) | `agent` | allowed | allowed |

Safe git read-only commands (`show`, `log`, `diff`, `status`, `blame`, `rev-parse`, `ls-files`, `cat-file`, `describe`, `for-each-ref`, `reflog`, `shortlog`) are allowed in every policy.

## Roles

### Executor — read/review (strict-read-only)

- `explore` (COMPOSER) — codebase exploration, grep/find, git archeology
- `code-reviewer` (COMPOSER) — code review, pattern checking
- `docs-researcher` (COMPOSER, context7) — library docs, API lookup
- `analogy-builder` (COMPOSER) — analogies, metaphors
- `structured-explainer` (COMPOSER) — structured explanations

### Executor — reason/modify (default permissive)

- `perspective-architect` (SONNET) — cross-cutting design perspective
- `implementer` (SONNET, dart?, figma?) — write code, run tests
- `enforcer` (SONNET) — rule/convention enforcement edits
- `adversarial-attacker` (SONNET) — break things, find attack surfaces
- `verifier` (COMPOSER, standard policy) — run tests, confirm pass/fail

### Executor — Flutter

- `flutter-app-builder` (SONNET, dart, figma?)
- `flutter-test-writer` (SONNET, dart)
- `flutter-mobile-release-manager` (SONNET, dart)

### Executor — Kotlin/Spring

- `kotlin-spring-app-builder` (SONNET, context7)
- `kotlin-spring-test-writer` (SONNET, context7?)
- `kotlin-spring-release-manager` (SONNET, context7?, release_scope: customer)

### Executor — plugin work

- `plugin-architect` (SONNET) — plugin design reasoning (no writes)

### Coordinator — re-dispatch

- `planner` (SONNET, paradius, max 10) — plan decomposition + nested dispatch
- `plugin-updater` (SONNET, paradius+context7, max 15, dev_repo_only) — plugin lifecycle

Dispatch any of these via `paradius_dispatch({ role: "<name>", task: "..." })`. Reviewer variants (`flutter-code-reviewer`, `objective-reviewer`, `kotlin-spring-code-reviewer`) are resolved to `code-reviewer` automatically.
