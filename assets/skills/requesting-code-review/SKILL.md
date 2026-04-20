---
name: "requesting-code-review"
description: "Use when completing a task or feature, or before merging — to catch issues before they cascade. In Paradius this dispatches an internal review role via paradius_dispatch, not any external subagent system."
---

# Requesting code review

Code review in Paradius is an internal dispatch to a reviewer role via `paradius_dispatch`. It is **separate** from the mandatory `review-gates` that run after every plan execution. Use this skill when you want extra review beyond the two gates, or when there was no plan.

**Core principle:** Review early, review often. The reviewer works with the diff + plan, not with your session history.

## When to request extra review (beyond `review-gates`)

**Mandatory:**
- After completing a major feature, even if `review-gates` already passed.
- Before merging to `main` / long-lived branch.
- After a non-trivial refactor that could regress behaviour.

**Optional but valuable:**
- When stuck — fresh perspective from `adversarial-attacker` or `code-reviewer`.
- Before a large refactor — baseline correctness check.
- After fixing a complex bug — confirm the fix does not ship new regressions.

If you have NOT run `review-gates` yet, STOP. `review-gates` is mandatory post-execution. `requesting-code-review` is on top of it.

## Which reviewer role to dispatch

| Intent | Role (paradius_dispatch) | Notes |
|---|---|---|
| Correctness + conventions + severity-ranked findings | `code-reviewer` | Default. COMPOSER. |
| Neutral evidence-based findings without severity labels | `objective-reviewer` | When you want the user to assess severity. |
| Failure-scenario generation | `adversarial-attacker` | SONNET. Stress-tests edge cases. |
| Flutter-specific review | `flutter-code-reviewer` | Enforces Flutter rule profile. |
| Kotlin + Spring review | `kotlin-spring-code-reviewer` | Enforces Kotlin/Spring rule profiles. |

## How to dispatch

1. **Capture the diff reference.** Use `git diff <base>..HEAD`, a commit range, or the list of files changed on the current branch.
2. **Dispatch via `paradius_dispatch`.**
   ```
   paradius_dispatch({
     role: "<reviewer-role>",
     task: "Review the diff between <base> and HEAD against the plan at <plan-path>. Use <stack> conventions.",
     context: [
       "path/to/plan-or-requirements.md",
       "path/to/file1.ts",
       "path/to/file2.ts",
       ...
     ]
   })
   ```
3. **Supply the plan or requirements.** The reviewer needs the intent. Without it, findings are speculative.
4. **Announce the dispatch.** `Using requesting-code-review to dispatch <role> for <scope>.`

## Review input template

Pass these inputs inside the `task` string or as `context` file paths:

| Placeholder | Meaning |
|---|---|
| `WHAT_WAS_IMPLEMENTED` | One-sentence summary of the change. |
| `PLAN_OR_REQUIREMENTS` | Path to the plan doc, the approved Gate-2 plan, or the bug report. |
| `BASE_REF` | Commit / branch / tag that represents the pre-change state. |
| `HEAD_REF` | Commit / branch that represents the post-change state. |
| `STACK` | `flutter`, `kotlin+spring`, `node+typescript`, `plugin`, etc. |
| `OUT_OF_SCOPE` | Areas the reviewer should NOT flag (mirror of the plan's YAGNI). |

## Acting on feedback

After the reviewer returns, follow the `receiving-code-review` skill exactly. Summary:

- Fix **blocking** findings before moving on.
- Fix **critical / important** findings before merging.
- Note **minor / nit** findings as follow-ups.
- Push back on invalid feedback with technical reasoning — do not perform "agreement theatre".

## Red flags

| Thought | Action |
|---|---|
| "Review is overkill for this change" | FORBIDDEN. Invoke anyway — `review-gates` already decides scope for you. |
| "Plan was mental only, I'll skip passing plan context" | FORBIDDEN. Write one sentence of intent. Pass it. |
| "I'll argue with every finding" | FORBIDDEN. `receiving-code-review` defines how to respond. |
| "Ignore security findings, they're not in scope" | FORBIDDEN. Security is always in scope. |
| "Dispatch without a plan ref is fine" | FORBIDDEN. Without intent, the reviewer cannot separate regressions from intended changes. |

## Integration

- Upstream (usually): `executing-plans` completed + `review-gates` passed.
- Downstream: `receiving-code-review` (how to respond), `verification-before-completion` (before final completion claim).
- Related roles: `code-reviewer`, `objective-reviewer`, `adversarial-attacker`, `flutter-code-reviewer`, `kotlin-spring-code-reviewer`.

## The Bottom Line

Review is a dispatch in Paradius. It goes to an internal role via `paradius_dispatch`. It expects plan context. It is ON TOP of `review-gates`, not a replacement.
