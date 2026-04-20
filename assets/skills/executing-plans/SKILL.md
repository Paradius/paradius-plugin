---
name: "executing-plans"
description: "Use when a coordinator (or main chat, for inline plans) is about to dispatch executors to run an approved plan. Binds each plan subtask to the test-driven-development / review-gates chain and enforces evidence capture per task."
---

# Executing plans

<HARD-GATE>
A plan cannot begin execution until:
1. `brainstorming` Gate 2 returned an "Approve" variant for the plan.
2. The plan passes the RED-step check from `test-driven-development`: every implementation subtask has a preceding RED (failing-test) subtask.

Dispatching executors against a plan that fails either check is a compliance failure. No exceptions. No overrides.
</HARD-GATE>

<FORBIDDEN-VOCABULARY>
The words **trivial, straightforward, s-i-m-p-l-e, quick, easy, minor, single, just, only, batch-dispatch** are FORBIDDEN when deciding how to execute a plan. Subtasks are executed one by one, with evidence captured per task. Parallel dispatch is allowed only when all conditions in the "Parallelism" section below are satisfied AND the plan explicitly marks the subtasks as parallel-safe.
</FORBIDDEN-VOCABULARY>

## The Iron Law

```
ONE SUBTASK → ONE DISPATCH → ONE EVIDENCE CAPTURE.
EVIDENCE MUST BE OBSERVED BEFORE THE NEXT DISPATCH.
```

"Evidence" means: test output, build output, file diff, breadcrumb written. Not "the subagent reported success."

## When to use

| Context | Invoke `executing-plans`? |
|---|---|
| User says "execute the plan", "run the plan", "implement it" | Yes. |
| `brainstorming` Gate 2 just returned Approve | Yes. |
| You have a multi-subtask plan document and about to dispatch the first executor | Yes. |
| Single-subtask plan, inline, trivial-scope (see `brainstorming` rules for what qualifies) | Optional — still follow RED → GREEN per subtask. |
| No plan exists yet | STOP. Invoke `writing-plans` first. |

## Who executes

- **Main chat (director)** coordinates, does not execute. Main's sole job during execution is to dispatch, observe evidence, and move to the next subtask.
- **Executors (Sonnet/Composer)** run one subtask at a time. Their role body (e.g. `implementer.md`) carries the per-subtask protocol.
- **Coordinator (Sonnet, `planner` role)** may itself execute a plan by dispatching sub-executors; recursion is permitted up to one level.

## Per-subtask execution protocol

For every subtask in the plan, in order:

1. **Announce** the subtask verbatim from the plan.
2. **Classify** the subtask as RED (write failing test), GREEN (implement), REFACTOR (improve without changing behaviour), VERIFY (run commands only), or META (non-code change such as writing a doc).
3. **Dispatch** the appropriate executor with ONLY this subtask's scope in the task prompt. Do not let executors run ahead.

Cuando dispatches el implementer para un subtask específico del active_plan, PASALE el `subtaskId` en `DispatchInput`:

```json
{
  "role": "implementer",
  "task": "<subtask title or full task description>",
  "subtaskId": "<id from active_plan.subtasks>",
  "context": [...]
}
```

El dispatcher usa ese `subtaskId` para actualizar `active_plan.subtasks[<id>].status` a `"done"` o `"failed"` según el resultado, y guarda el `breadcrumb_path` del dispatch. Si omites el subtaskId, el subtask queda como `"pending"` en el tracking aunque el trabajo esté hecho.

4. **Capture evidence**:
   - RED → paste the exact failure output.
   - GREEN → paste the test-passing output AND the full-suite output.
   - REFACTOR → paste the full-suite output before and after.
   - VERIFY → paste the command output.
   - META → paste `git diff --stat` for the written file.
5. **Confirm the breadcrumb** was written under `.cursor-session/<sessionId>/breadcrumbs/` (the dispatcher writes it automatically). If the breadcrumb is missing, the dispatch failed — re-dispatch or halt.
6. **Move to next subtask** only after evidence is captured and breadcrumb is written.

If any step produces unexpected output (test fails for the wrong reason, suite has a new unrelated failure, file was not written), STOP. Go to the "Failure branches" section below.

## Failure branches

| Symptom | Action |
|---|---|
| RED test fails for a reason other than the missing implementation | Re-dispatch the subtask with a corrected test. Do NOT proceed to GREEN. |
| GREEN passes the new test but breaks another test | STOP. Do NOT move to next subtask. Dispatch a fix subtask; when green, resume. |
| Executor reports success but breadcrumb was not written | Re-dispatch; the breadcrumb is not optional. |
| Executor produces files outside the plan's Deliverables list | Revert the out-of-scope changes via `shell` subagent. The plan is the contract. |
| Evidence does not match the plan's Acceptance clause | STOP. Plan failed acceptance. Return to `writing-plans` / `brainstorming` Gate 2. |

## Parallelism

Parallel dispatch is allowed ONLY if ALL of the following hold. If ANY are unclear, default to sequential.

1. The plan explicitly marks the subtasks as parallel-safe (in the plan header or per-subtask).
2. There is zero shared-state between the subtasks: no shared file edited, no shared module, no shared migration, no shared resource, no order-dependent side effect.
3. Each subtask independently carries its own RED → GREEN evidence pipeline.
4. The number of concurrent dispatches is **≤ 3**. Higher concurrency degrades reviewability; the director cannot hold more evidence in working memory than that.
5. Main chat dispatches the subagents in ONE tool-call batch (parallel tool use), then polls each to completion before the next wave. No interleaved synchronous work.
6. Breadcrumb + summary update still runs per subtask after each dispatch returns.

If any subtask touches the same file as another, or if any subtask's success depends on another subtask's GREEN state, treat them as sequential.

## Review chain

Every plan execution ends with `review-gates`:

1. **Spec-compliance gate** — did every subtask in the plan produce its declared Deliverables, and is RED-GREEN evidence present for every implementation subtask?
2. **Code-quality gate** — do the produced tests avoid the anti-patterns in `skills/test-driven-development/testing-anti-patterns.md`?

Execution is not "done" until both gates pass.

## Red flags — STOP

| Thought | Action |
|---|---|
| "I'll dispatch all subtasks in parallel to save time" | FORBIDDEN unless every rule in the "Parallelism" section holds. Default is sequential. |
| "Evidence capture is slowing me down, I'll batch it" | FORBIDDEN. One evidence per subtask, per dispatch. |
| "Executor said success, no need to read output" | FORBIDDEN. Main reads every output. |
| "I'll skip the breadcrumb for this one subtask" | FORBIDDEN. Breadcrumbs are non-optional. |
| "The plan has a subtask without RED step, I'll execute anyway" | FORBIDDEN. Return to `writing-plans`. |
| "Full suite takes too long, I'll skip on this GREEN" | FORBIDDEN. Full suite on every GREEN. |

## Integration

- Upstream: `brainstorming` (Gate 2), `writing-plans`, `orchestrator` (routing decision).
- Downstream: `review-gates` (post-execution), `verification-before-completion` (before completion claim).
- Companion: `test-driven-development` (per-subtask RED/GREEN protocol). Parallel execution is a mode of this skill, not a separate skill.

## The Bottom Line

Executing a plan is not "running commands". It is observing evidence after every dispatch.

Evidence before progression. Every subtask. Every time.

This is non-negotiable.
