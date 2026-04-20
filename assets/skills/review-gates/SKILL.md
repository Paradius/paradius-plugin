---
name: "review-gates"
description: "Use after an executor or a full plan execution completes, before declaring work done and before handing back to the user. Runs the two mandatory review gates: spec-compliance and code-quality."
---

# Review gates

<HARD-GATE>
No work is accepted without passing BOTH gates:

- **Gate A — Spec compliance.** The diff matches the approved plan. Every Deliverable exists. Every implementation subtask has RED-GREEN evidence.
- **Gate B — Code quality.** The produced code (especially tests) passes the quality checklist and avoids the anti-patterns in `testing-anti-patterns.md`.

Both gates MUST be executed as independent subagent dispatches. Main chat does NOT run the reviews itself. Skipping either gate is a compliance failure.
</HARD-GATE>

<FORBIDDEN-VOCABULARY>
**"looks good", "lgtm", "nothing obviously wrong", "probably fine", "ship it", "trust the executor"** are FORBIDDEN as substitutes for running the gates. The gates decide, not main chat's impression.
</FORBIDDEN-VOCABULARY>

## The Iron Law

```
PASSING BOTH GATES IS A PRECONDITION FOR COMPLETION.
BOTH GATES ARE INDEPENDENT DISPATCHES WITH INDEPENDENT EVIDENCE.
GATE FINDINGS ARE RESOLVED BEFORE THE NEXT GATE RUNS.
```

## When to use

| Context | Invoke `review-gates`? |
|---|---|
| Executor just finished a subtask | Optional per subtask for complex plans. |
| Full plan execution completed | Mandatory. |
| Before `verification-before-completion` | Mandatory — review-gates MUST run first. |
| Plan was trivially inline (single file, ≤3 lines) | Still run Gate A (spec compliance) at minimum; Gate B may be compressed. |
| User said "fast path, skip review" | FORBIDDEN. The user cannot waive the gates; only dispatch budget can. |

## Gate A — Spec compliance

Purpose: verify that what was implemented matches what was approved.

**Dispatch.** Run a `verifier` (executor, COMPOSER) or `objective-reviewer` (executor, COMPOSER) subagent with the following inputs:

- The approved plan (`docs/specs/...-plan.md` or the Gate-2 plan text).
- The full diff of work produced (`git diff <base>..HEAD` or equivalent against `.cursor-session/breadcrumbs/`).
- The evidence captured during `executing-plans` (per-subtask outputs).

**Subagent returns a PASS / FAIL report with the following items:**

| Check | PASS criterion |
|---|---|
| Deliverables match | Every file listed in the plan's Deliverables exists. No unexpected files outside Deliverables. |
| Subtasks covered | Every subtask in the plan has a corresponding change or explicit skip justification. |
| RED-GREEN evidence | For every implementation subtask, RED-step output AND GREEN-step output are present in the execution log. |
| "Not in scope" respected | No changes to files the plan explicitly excluded. |
| Acceptance clause satisfied | The plan's Acceptance command was run and produced the expected output. |

**FAIL response.** Findings are returned to the executor (or main chat if inline) with exact plan references. Work resumes in `executing-plans`. Gate A re-runs only after fixes land.

## Gate B — Code quality

Purpose: verify that the produced code (and especially the produced tests) is maintainable and not brittle.

**Dispatch.** Run a `code-reviewer` (executor, COMPOSER) subagent with the following inputs:

- The full diff.
- The stack-appropriate rule profile (`flutter`, `kotlin`, `spring`, `simpl-spring` as applicable).
- `skills/test-driven-development/testing-anti-patterns.md`.

**Subagent returns severity-ordered findings with the following categories:**

| Category | Blocking? |
|---|---|
| Test quality anti-pattern (any of the 15 patterns in `testing-anti-patterns.md`) | Yes. |
| Implementation bug or regression | Yes. |
| Architecture / boundary violation | Yes. |
| Security concern (auth, secrets, input validation) | Yes. |
| Missing error handling | Yes. |
| Style / naming / documentation | Non-blocking (report only). |

**Blocking findings** MUST be resolved by dispatching a fix subtask and re-running Gate B. Non-blocking findings may be attached to the PR/summary as follow-ups.

## Dispatch protocol

Both gates follow the same dispatch shape:

1. Main chat announces: `Invoking review-gates / Gate <A|B>.`
2. `paradius_dispatch` to the reviewer role.
3. Reviewer returns structured output (PASS + findings, or FAIL + findings).
4. Main captures the output in `.cursor-session/breadcrumbs/NNN_review-gate-<A|B>.md` via a `shell` subagent.
5. If FAIL, main enters the resolution branch below. If PASS, main proceeds.

## Resolution branch on FAIL

1. Summarise findings for the user via one `AskQuestion` with options:
   - **Resolve now** — dispatch fixes subagent. Re-run the failed gate after.
   - **Revise plan** — findings reveal a plan flaw; return to `writing-plans`.
   - **Accept as follow-up** — ONLY for non-blocking findings; attach to the backlog.
2. Act on the user's choice. Do NOT assume "resolve now" without asking.

## Red flags — STOP

| Thought | Action |
|---|---|
| "I'll review it myself in main chat" | FORBIDDEN. Both gates are independent dispatches. |
| "Gate B is overkill for this small change" | FORBIDDEN. Main chat does not judge review scope. |
| "Executor was careful, we can skip Gate A" | FORBIDDEN. The gates do not trust the executor. |
| "No blocking findings, I'll declare done" | OK — proceed to `verification-before-completion`. |
| "Findings exist but user wants to ship" | Use the resolution branch. User must choose explicitly. |

## After Gate B passes — mark session complete

When Gate A (spec compliance) AND Gate B (code quality) both pass, mark the session as completed by invoking the `paradius_session_complete` MCP tool:

- `session_id`: the current `PARADIUS_SESSION_ID` from your context.
- `outcome`: `"gates-passed"`.
- `note` (optional): a 1-line summary of what the session shipped.

This writes the `.session.done` marker so the session won't be reported by `detectIncompleteSessions` on future chat starts. Failing to call this after successful work does NOT break anything (the detection criterion now only surfaces sessions with disrupted dispatches), but it's cleaner bookkeeping.

Skip this step if ANY gate failed or if the user aborted the work — in those cases the session should remain reportable.

## Integration

- Upstream: `executing-plans` (runs after each plan completes).
- Downstream: `verification-before-completion` (runs after review-gates passes).
- Companion: `test-driven-development`, `testing-anti-patterns.md`, `requesting-code-review` (for external review beyond gates), `objective-reviewer` / `code-reviewer` roles.

## The Bottom Line

Two gates. Two dispatches. Two sources of evidence.

No work is done until both say so.

This is non-negotiable.
