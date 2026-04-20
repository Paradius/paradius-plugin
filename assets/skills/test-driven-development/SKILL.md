---
name: "test-driven-development"
description: "Use when implementing any feature, bugfix, or behavior change, before writing implementation code. Enforces RED-GREEN-REFACTOR with falsifiable tests, and binds the planner / implementer / review-gates chain to test-first discipline."
---

# Test-Driven Development

<HARD-GATE>
No production code is written before a test that can fail has been authored and observed failing for the reason the new code is meant to address.

This gate fires at TWO points in the Paradius dispatch chain:

- **Planner (coordinator tier):** every subtask of the plan MUST start with a concrete failing-test step. A plan that lists implementation steps without a preceding "write failing test" step is rejected at Gate 2 of `brainstorming`.
- **Implementer (executor tier):** MUST run the failing test in the current message BEFORE writing any implementation. "Obvious fix" is not an override.

Violating either point is a compliance failure. No exceptions. No overrides.
</HARD-GATE>

<FORBIDDEN-VOCABULARY>
The following rationalizations are forbidden when deciding whether to write a test first:

**trivial, straightforward, s-i-m-p-l-e, quick, easy, minor, single, just, only, obvious, clearly, surely**

Models use these labels to bypass the RED step. Entry is non-negotiable. The RED step fires for every behavior change. It exits fast when the test is easy to write. Skipping it is not allowed.
</FORBIDDEN-VOCABULARY>

## The Iron Law

```
NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST.
THE TEST MUST HAVE BEEN OBSERVED FAILING, IN THIS MESSAGE,
FOR THE REASON THE NEW CODE IS MEANT TO ADDRESS.
```

A test that passes on the first run is either testing nothing new (dead test) or asserting the wrong thing (false-positive test). Both are worse than no test.

## The Red-Green-Refactor Cycle

```
1. RED    — Write the smallest test that captures ONE behavior.
           Run it. Confirm it FAILS for the expected reason
           (not a typo, not a missing import, not a wrong assertion).
2. GREEN  — Write the minimum code that makes the test pass.
           Run it. Confirm it passes.
           Run the full suite. Confirm nothing else broke.
3. REFACTOR — Improve names, remove duplication, tighten types.
           Re-run the suite after every refactor.
           If the suite turns red, revert the refactor step
           (not the implementation).
```

The cycle is atomic per behavior. Each run of the cycle produces one committable unit of work.

## Role-by-role contract

### Planner (Sonnet, coordinator tier)

When writing a plan for `docs/specs/…-plan.md`, the planner MUST:

1. List subtasks in the form `<N>. [RED] ... / <N+1>. [GREEN] ...`. Every implementation step has a preceding RED step.
2. For each RED step, specify:
   - Test file path (`tests/unit/<thing>.test.mjs` or equivalent).
   - One-line description of what the test asserts.
   - The exact failure message or assertion output that the test is expected to produce before the implementation lands.
3. For each GREEN step, specify:
   - The command that proves the new test now passes (`node --test tests/unit/<file>`).
   - The command that proves the whole suite still passes (`pnpm test`).
4. Include the **"Not in scope (YAGNI)"** section listing tests / behaviors explicitly omitted.

A plan that violates any of the above is rejected at `brainstorming` Gate 2. The plan is returned to the planner for rework.

### Implementer (Sonnet, executor tier)

When executing a plan step, the implementer MUST:

1. Announce `Starting RED step for: <subtask>`.
2. Author the test file.
3. Run it. Capture the exact failure output.
4. Paste the output verbatim in the response.
5. If the failure is not for the expected reason, STOP. Fix the test first. Do not write implementation code on a test that failed for the wrong reason.
6. Only then author the implementation.
7. Re-run the test. Confirm it passes.
8. Run the full suite. Confirm nothing else broke.
9. Announce `Completed GREEN for: <subtask>` with the test output as evidence.

Implementer answers that skip step 3-5 are treated as a failed dispatch and re-dispatched.

### Review-gates (review chain after implementer)

The `review-gates` skill runs two passes after the implementer:

1. **Spec compliance gate** — checks that every plan subtask has a RED step and a GREEN step in the diff, and that the RED step's failure output was captured.
2. **Code quality gate** — checks the tests themselves for anti-patterns (see `testing-anti-patterns.md`). A test that is brittle, tautological, or implementation-coupled is a blocking finding.

## Falsifiability checklist

Before claiming a test is good, verify all of these:

| Check | Question | Passing criterion |
|---|---|---|
| Asserts a concrete value | Does the test assert a specific value, state, or side-effect? | Yes — not `!= null`, not `typeof result === 'object'`. |
| Would catch a regression | If I delete the implementation, does the test fail? | Yes — run the mutation mentally or actually. |
| Tests behavior, not shape | Does the test describe what the code does for the user, not how it does it internally? | Yes — renaming an internal method must not break the test. |
| Single responsibility | Does this test assert ONE behavior? | Yes — if the name needs "and", split it. |
| Independent | Does this test pass when run in isolation? | Yes — no ordering, no shared state with other tests. |
| Deterministic | Does this test pass 100 times out of 100? | Yes — no `Date.now`, no `Math.random`, no network. |

A test that fails any check is rewritten before the implementation is touched.

## Common failures and their fixes

| Failure pattern | Symptom | Correct response |
|---|---|---|
| Test passes on first run | RED was never observed | DELETE the assertion, re-run (must fail), restore. Or pick a stricter assertion. |
| Implementation written first | "I already know the shape" | Revert the implementation to git HEAD. Write the test. Observe red. Restore implementation. Confirm green. |
| Test asserts only shape | `expect(result).toBeDefined()` | Rewrite assertion to the exact expected value or state change. |
| Test mocks everything | No real code path is exercised | Replace mocks with fakes or real dependencies where affordable. Mock only slow or external systems. |
| Test uses sleep | `await sleep(100)` | Replace with an explicit wait on the observable condition. |
| Test fails for wrong reason | Typo, import error | Fix the wrong-reason failure. Re-run. Confirm it now fails for the right reason BEFORE implementing. |

Detailed catalog: `skills/test-driven-development/testing-anti-patterns.md`.

## Regression-fix protocol

When fixing a reported bug:

1. Identify the exact symptom (error message, wrong output, bad state).
2. Write a test that reproduces the symptom with a concrete assertion.
3. Run it. Observe it fail for the documented symptom.
4. Fix the bug.
5. Re-run the test. Observe green.
6. **Revert the fix.** Re-run the test. Observe red again. This proves the test actually guards against the bug.
7. Restore the fix. Re-run. Observe green.
8. Run the full suite.

This RED → GREEN → RED → GREEN cycle is the only way to prove a regression test works. Skipping step 6 is a compliance failure.

## Red flags — STOP

| Thought | Action |
|---|---|
| "I already know this will pass, I'll just write the code" | FORBIDDEN. Write the RED test first. The gate decides. |
| "The test is obvious, no need to run it red" | FORBIDDEN. Observation of red is mandatory. |
| "I'll write one test for the whole feature" | Split it. One behavior per test. |
| "The assertion is good enough for now" | Apply the falsifiability checklist. If any item fails, rewrite. |
| "The test mocked the method I'm testing" | You are testing the mock. Fix the test. |
| "It passed locally, I don't need full suite" | FORBIDDEN. Full suite runs on every GREEN. |
| "The failing output was confusing, I'll skip pasting it" | FORBIDDEN. The output is the proof. Paste it. |
| "Regression test works, I don't need to revert the fix to check" | FORBIDDEN. RED → GREEN → RED → GREEN is mandatory. |

## Integration with other skills

- **Upstream (`writing-plans`)** — every plan MUST have RED steps interleaved with GREEN steps. Plans without RED steps are rejected at `brainstorming` Gate 2.
- **Upstream (`brainstorming`)** — Gate 2 of brainstorming rejects plans that do not comply with the structure in "Planner" above.
- **Downstream (`executing-plans`)** — when a coordinator dispatches `implementer`, the implementer skill body inherits the implementer-role contract in this file.
- **Downstream (`review-gates`)** — the spec-compliance gate and the code-quality gate both cite this file. A review finding of the form "test missing RED step" MUST cite `skills/test-driven-development/SKILL.md` as the governing skill.
- **Downstream (`verification-before-completion`)** — the Iron Law here is a strict subset of that skill's Iron Law. You cannot claim a feature is done without fresh RED-GREEN evidence.
- **Companion:** `testing-anti-patterns.md` — detailed catalog of test-quality failures.

## The Bottom Line

The RED step is not paperwork. It is the only way to know the test works.

Evidence before code. Every time.

This is non-negotiable.
