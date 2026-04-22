---
name: "self-audit"
description: "Use when running a recurring Paradius plugin delta-audit; merges findings in audit-state.json and gates iterations."
---

# Self-audit (plugin)

<SUBAGENT-STOP>
If dispatched as a subagent, skip this skill.
</SUBAGENT-STOP>

<HARD-GATE>
**MAX_ITERATIONS = 3.** Do not exceed three completed audit loop iterations in one run unless the user explicitly approves a higher cap via `AskQuestion` with options (including to stop). All user-visible choices in this flow use `AskQuestion`; prose-only questions in chat are forbidden.
</HARD-GATE>

## Purpose

Run the **plugin-architect** role in **delta-audit** mode so each pass updates `.cursor-session/<sessionId>/audit-state.json` instead of starting from zero. Main chat reads this skill, performs the I/O, dispatches, and updates state. The skill is declarative: no TypeScript orchestration in the plugin implements this loop.

## Preconditions

- Active Paradius `session_id` is known and matches the directory under `.cursor-session/`.
- `paradius_dispatch` to `plugin-architect` is allowed for the session.
- The workspace path to `audit-state.json` is writable (resolved via the same `auditStatePath` contract as the plugin library: `.cursor-session/<sessionId>/audit-state.json`).

## Iteration limit

**Hard cap:** 3 completed iterations. Track `current_iteration` in the state file after each `mergeFindings` + write cycle (see **Step 6**). If `current_iteration >= 3` before starting a new dispatch, stop the loop, summarize, and `AskQuestion` whether to reset scope or end.

## The audit loop (8 steps)

1. **Path:** Build the audit state file path: `.cursor-session/<sessionId>/audit-state.json` (plugin helper name: `auditStatePath`).

2. **Load or bootstrap:** `readAuditState` that path. If `null`, create initial state: `schema_version: 1`, `findings: []`, `current_iteration: 0`, `max_iterations: 3`, `stopped_at: null`, `stop_reason: null`, and valid `session_id` / `created_at` / `last_updated_at`, then `writeAuditState`.

3. **Stop if terminal:** If `stop_reason` is not `null`, or `stopped_at` is not `null`, or `current_iteration >= MAX_ITERATIONS` (3), do not dispatch again; report current findings and use `AskQuestion` for next action (stop, reset file, or user-approved extra round).

4. **Dispatch (delta):** `paradius_dispatch` **plugin-architect** with a first-line token **`[AUDIT_DELTA]`** and body that includes: **prior path** to `audit-state.json` (or its findings JSON) as `prior_findings_path`, and **iteration** = next loop index the architect should use for `found_at_iteration` (after merge you will set `current_iteration` per steps 5–6).

5. **Parse architect output:** From the response, extract the JSON finding list (or equivalent structured block). Reject or normalize invalid rows before merge. Do not merge from unconstrained prose.

6. **Merge, then bump iteration:** `state = mergeFindings(state, newFindings)`. `mergeFindings` does **not** increment `current_iteration`; the skill does: set `state.current_iteration` to the previous value plus one, then set `state.last_updated_at` if not already set by merge.

7. **Stop condition (grep):** If the full architect text contains the line **`STOP_CONDITION_MET: no new findings ≥ medium`**, set `state.stop_reason = "stop_condition_met"` and `state.stopped_at = <unix ms>`. (That exact string is the stop signal for this loop end.)

8. **Persist and continue:** `writeAuditState`. If not stopped and under `MAX_ITERATIONS`, one `AskQuestion` to run another pass or end (ending sets `stop_reason: "human_stop"` if the user opts out of further audits).

## When to use

- User asks to **audit the Paradius plugin** repeatedly until stable or time-boxed.
- A prior audit left `audit-state.json` and the user wants a **follow-up pass** that dedupes by `id`.

## Anti-patterns

- **Skipping load/write:** Mutating a copy in chat without `readAuditState` / `writeAuditState` after every merge.
- **Bumping `current_iteration` inside `mergeFindings`:** The library function must stay pure; the skill alone increments the counter.
- **Treating the architect’s narrative as JSON:** You must parse a structured `findings` list; free-form text is not a finding list.
- **Ignoring the stop string:** Failing to scan for `STOP_CONDITION_MET: no new findings ≥ medium` leaves the loop open when the architect signaled done.
- **Exceeding three iterations** without an explicit `AskQuestion` approval to continue past the default cap.

## Architect task template

Use this as the user-facing task line when asking main to hand off to **plugin-architect** (include `[AUDIT_DELTA]` in the first line of the request):

```
[AUDIT_DELTA] Delta-audit: read prior findings at <prior_findings_path>, iteration <n>. Update findings only; emit STOP line when the stop condition in agents/plugin-architect.md Delta-audit mode is met.
```

## Non-goals (YAGNI)

- No automatic scheduling, cron, or background worker.
- No MCP stubbing of `paradius_dispatch` inside tests beyond normal integration tests; production flow stays main + dispatch + file state.
- No new roles or new plugin installs required beyond loading this skill and the updated `plugin-architect` body after `pnpm paradius-install`.

## Integration

- State schema and merge semantics live in `src/lib/audit-state.ts` (read/write/merge, `stop_reason` literals).
- **plugin-architect** agent body defines **Delta-audit mode** (inputs, constraints, JSON shape, stop string).
- After changing this skill or the agent file, the operator must run `pnpm paradius-install` from the plugin dev repo to refresh the install tree.
