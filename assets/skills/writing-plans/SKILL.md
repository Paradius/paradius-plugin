---
name: "writing-plans"
description: "Use when a task has a spec, multi-step requirements, or the user asks for a plan, before touching code. Decides between planning inline vs dispatching the `planner` coordinator."
---

# Writing plans

A plan exists so dispatch is deterministic. If you cannot state the file paths, the subtasks, and the acceptance signal, you are not ready to dispatch.

## When to plan

| Signal | Action |
|---|---|
| User says "plan", "spec", "how would you", "design" | Write a plan. |
| Task touches >1 area, >3 files, or introduces a new pattern | Write a plan. |
| Task has ambiguity after `brainstorming` Gate 1 | Write a plan; Gate 2 will approve it. |
| Single-file edit with clear verb | No plan; dispatch executor directly. |

## Inline plan vs dispatch `planner`

| Criterion | Inline (Main writes the plan) | Dispatch `planner` coordinator |
|---|---|---|
| Subtask count | ≤5 | >5 or unknown |
| Cross-domain (flutter + backend + infra) | No | Yes |
| Requires deep codebase exploration to shape | No | Yes |
| Result is short enough to paste in chat | Yes | No — lives in `docs/` |

If in doubt, dispatch `planner`. Main's Opus tokens are expensive; `planner` runs on Sonnet and has the `paradius` MCP to recursively decompose.

## Minimum plan shape

Every plan (inline or dispatched) MUST contain:

1. **Objective** — one sentence. What outcome proves this is done.
2. **Deliverables** — explicit file paths and what changes in each.
3. **Subtasks** — atomic units. One concern each. Mark parallel vs sequential. **Every implementation subtask MUST be preceded by a RED (failing-test) subtask** — see `test-driven-development` for the binding protocol.
4. **Not in scope (YAGNI)** — what this plan deliberately skips.
5. **Acceptance** — the command/evidence that proves success (`pnpm test`, `node scripts/build.mjs`, specific assertion output).

Plans without "Not in scope", without a concrete acceptance signal, or without RED/GREEN pairing in their implementation subtasks are rejected at `brainstorming` Gate 2.

### Subtask shape (RED / GREEN pairing)

Every implementation subtask appears as an alternating pair:

```
N.   [RED]   Write <test file path>.
             Assertion: <one-sentence description>.
             Expected failure: <exact message the test produces before implementation>.

N+1. [GREEN] Implement <source file path>.
             Acceptance: <command> prints <expected output>.
             Full suite: <pnpm test | ./gradlew test | node --test>.
```

Non-implementation subtasks (docs, config, migration writes) may omit the RED step but must still declare their acceptance command.

## Where plans live

- **Inline plan**: paste in chat or in the Gate 2 `AskQuestion` body. No file.
- **Dispatched plan**: `planner` writes to `docs/specs/YYYY-MM-DD-<topic>-plan.md` or the handoff folder if it belongs to a larger phase.

## Handoff to coordinator

When the plan is approved and a coordinator is about to execute it, the coordinator itself is bound by `rules/coordinator/03-plan-before-dispatch.mdc` — it will re-decompose at its own tier. Do not over-specify implementation details; leave room for the coordinator to plan its own dispatches.

## Red flags

| Thought | Action |
|---|---|
| "I'll dispatch first and figure out the plan as I go" | FORBIDDEN. Plan first. |
| "This plan has 8 subtasks but I'll run it inline" | Dispatch `planner`. |
| "No need for 'Not in scope', it's obvious" | Write it anyway. Makes boundary auditable. |
| "I know the file paths, no need to write them" | Write them. They become the deliverables list. |
| "This subtask is too small for a RED step" | FORBIDDEN. Every implementation subtask pairs with a RED. `test-driven-development` is binding. |
| "I'll add one mega-RED covering many behaviors" | Split. One RED per behavior. |
| "I'll describe the test abstractly" | Specify test file path, assertion, and expected failure output. Vague tests get rejected. |

## Integration

- Trigger: Gate 2 of `brainstorming`, or direct "write a plan for X" request.
- Upstream: `orchestrator` decides whether to invoke this skill and whether to dispatch `planner` or plan inline.
- Downstream: `executing-plans` executes approved plans; `review-gates` checks plan compliance after execution.
- Binding sibling: `test-driven-development` — defines the RED/GREEN pairing that every plan MUST respect. A plan is rejected if it does not honour it.
- Related rules (coordinator tier): `rules/coordinator/03-plan-before-dispatch.mdc`, `rules/coordinator/04-verify-executor-output.mdc`.
