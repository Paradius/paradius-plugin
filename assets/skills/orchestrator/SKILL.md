---
name: "orchestrator"
description: "Use after Gate 1 classifies work; chooses skill chains and dispatch order before executors."
---

# Orchestrator

<HARD-GATE>
Routing decisions are made by `orchestrator`, not by main chat. Every creative / modification / debug request produces ONE orchestrator invocation after `brainstorming` Gate 1 and BEFORE any executor dispatch. Skipping the orchestrator for "small" tasks is forbidden — the gate decides scope, not main chat.
</HARD-GATE>

<FORBIDDEN-VOCABULARY>
**"I'll just dispatch X", "skip orchestrator for this", "small task no routing needed", "I already know the flow"** are FORBIDDEN rationalizations. Entry is non-negotiable. The orchestrator exits fast when routing is obvious.
</FORBIDDEN-VOCABULARY>

## The Iron Law

```
EVERY DISPATCH PLAN IS AN ORCHESTRATOR OUTPUT.
MAIN CHAT NEVER DISPATCHES WITHOUT AN ORCHESTRATOR-PRODUCED PLAN.
```

## When to use

| Context | Invoke `orchestrator`? |
|---|---|
| `brainstorming` Gate 1 just returned a classification | Yes. |
| `systematic-debugging` Phase 1 just confirmed the bug class | Yes. |
| Plan document just landed; ready to execute | Yes. |
| User said "just run the tests" | Optional — if routing is a single `shell` dispatch, compress orchestrator to one-line routing. |
| Already inside an orchestrator-produced plan, moving to next subtask | No — stay in `executing-plans`. |

## Inputs the orchestrator needs

The orchestrator produces a routing plan from these inputs:

1. **Request classification** from `brainstorming` Gate 1 (CREATE / MODIFY / DEBUG / READ-ONLY / META).
2. **Active profile** (`simpl` / `core`) and detected **capabilities** (`flutter`, `kotlin`, `spring`, `simpl-spring`, etc.) from the session-start hook.
3. **Plan artefact** (either a doc path, or an inline plan produced by `writing-plans`).
4. **User-provided constraints** (deadlines, "no new deps", "follow existing pattern X").

If any input is missing, return a SHORT `AskQuestion` to main requesting it. Do not infer.

## Outputs the orchestrator produces

A routing plan, in the following shape:

```
## Orchestrator routing plan for <request>

### Classification
- Intent: CREATE | MODIFY | DEBUG | READ-ONLY | META
- Profile: simpl | core
- Capabilities: flutter, kotlin, spring, simpl-spring (comma-separated)

### Skills to chain (in order)
1. <skill-name>  — purpose
2. <skill-name>  — purpose
...

### Roles to dispatch (in order)
1. <role> — task scope (one sentence)
2. <role> — task scope (one sentence)
...

### Evidence gates
- After role 1: <what evidence main captures>
- After role N: <final verification>

### Not in scope
- <what this routing deliberately excludes>
```

The routing plan is surfaced to main chat as the content of `brainstorming` Gate 2's `AskQuestion` body.

## Common routing patterns

### Pattern 1 — "Implement feature X"

1. Skills: `brainstorming` (already fired Gate 1) → `writing-plans` → `test-driven-development` → `executing-plans` → `review-gates` → `verification-before-completion`.
2. Roles: `explore` (1× for context) → `perspective-architect` or `implementer` (per subtask) → `verifier` (Gate A) → `code-reviewer` (Gate B).
3. Evidence: RED/GREEN per subtask; full-suite after each GREEN; review outputs captured.

### Pattern 2 — "Fix bug X"

1. Skills: `systematic-debugging` → `test-driven-development` (write failing regression test) → `executing-plans` → `review-gates`.
2. Roles: `explore` (reproduce) → `adversarial-attacker` (edge cases) → `implementer` (fix) → `verifier` (Gate A) → `code-reviewer` (Gate B).
3. Evidence: RED → GREEN → RED → GREEN regression cycle (see `test-driven-development` "Regression-fix protocol").

### Pattern 3 — "Explain how X works" (read-only)

1. Skills: none (no mandatory gate for read-only).
2. Roles: `explore` (1-2×) → `structured-explainer` (1×).
3. Evidence: the explanation document produced by `structured-explainer`.

### Pattern 4 — "Write tests for X"

1. Skills: `writing-plans` (if >3 tests) → `test-driven-development` → `executing-plans` → `review-gates` (Gate B mostly).
2. Roles: `flutter-test-writer` / `kotlin-spring-test-writer` / appropriate test-writer role.
3. Evidence: each test is authored RED first (fail), then the SUT's current behavior is verified (either pass — documenting existing behavior — or fail, revealing a bug).

### Pattern 5 — "Update the plugin itself"

1. Skills: `using-plugin` (plugin-updater section) → `writing-plans` → `test-driven-development` → `executing-plans` → `review-gates`.
2. Roles: `plugin-architect` → `implementer` → `verifier` → `code-reviewer`.
3. Evidence: plugin's validation script + unit tests + trace tests (after reload).

## Red flags — STOP

| Thought | Action |
|---|---|
| "Routing is obvious, I'll skip orchestrator" | FORBIDDEN. Invoke it; it exits fast when obvious. |
| "I'll decide routing as I go" | FORBIDDEN. Routing is upfront. Evidence catches drift. |
| "Main chat can combine brainstorming + planning in one step" | FORBIDDEN. Each skill has its own output and gate. |
| "One role can do everything" | Usually wrong. Split by concern: explore / implement / verify / review. |
| "We can re-use the Flutter pattern for Kotlin work" | Apply Pattern 1 but substitute role names and rule profiles. |

## Fast-exit criteria

Score the request against these five criteria (1 point each):

1. **Explicit output artifact**: the request names a file, PR, class, or literal code fragment.
2. **Measurable success criterion**: the request says "tests pass", "renders correctly", "returns X", or similar.
3. **No open design decision**: the request does not imply a trade-off (e.g. library choice, data model shape).
4. **One-file-or-one-module scope**: the change fits in one file or one tight module.
5. **No cross-cutting concern**: the change does not cross auth, migrations, release process, or schema boundaries.

If the score is **≥ 4/5**: Gate 1 may use **at most one** `AskQuestion` (confirm or clarify one gap), then emit `exit: fast-exit` and set `context.brainstorm_score = "fast"`. If **2–3/5**, ask only for the missing criterion(s). If **≤ 1/5**, run the full Gate 1 dialogue.

This does **not** skip `orchestrator`. Fast-exit only informs routing; Gate 2 (plan approval before executor dispatch) still applies unless policy in `orchestrator` explicitly compresses it for the matched route.

## Route: `trivial-well-specified`

Precondition: `brainstorming` emitted `exit: fast-exit` (`context.brainstorm_score = "fast"`) **and** the work is **one** implementation dispatch (no dedicated test-writer leg, no separate review dispatches required by policy).

**Coordination shortcut (not a safety bypass):**

1. Omit the default chain `writing-plans` → `test-driven-development` → `executing-plans` → `review-gates` for this route only.
2. Dispatch **one** `implementer` via `paradius_dispatch({ role: "implementer", ... })` with a tight scope in the prompt body.
3. Main chat verifies the diff (e.g. `diff --stat` + spot-check).
4. Call `paradius_session_complete` with an outcome the session policy allows when the user confirms.

Shell policy, fail-closed hooks, and any **code** gate for `session_complete` still apply. If scope grows mid-flight, re-invoke `orchestrator` and fall back to Pattern 1 (`writing-plans` → `test-driven-development` → `executing-plans` → `review-gates` → `verification-before-completion`).

## Integration

- Upstream: `brainstorming` (Gate 1 hands off classification); `systematic-debugging` (Phase 1 hands off bug class).
- Downstream: `writing-plans` (plan produced), `executing-plans` (plan executed — includes the Parallelism rules when subtasks are parallel-safe), `review-gates` (post-execution review).
- Related: `using-plugin` — the director rules that prevent main chat from bypassing this skill.

## The Bottom Line

Routing is a decision. Decisions deserve a skill.

One orchestrator invocation per request. Evidence every step.

This is non-negotiable.
