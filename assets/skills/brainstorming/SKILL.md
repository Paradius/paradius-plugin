---
name: "brainstorming"
description: "Use before creative or modification work; gates understanding via AskQuestion."
---

# Brainstorming

<HARD-GATE>
Two gates fire for every creative/modification task. Skipping either is a compliance failure.
- Gate 1 (understanding) fires at START, before any exploration.
- Gate 2 (plan-approval) fires AFTER exploration, BEFORE dispatching the implementer.

Both use `AskQuestion`. Prose questions in chat body are forbidden. No overrides. No exceptions.

Exception: if the user already provided a plan document, Gate 1 may be compressed to a single confirmation question. Gate 2 still fires before dispatch.
</HARD-GATE>

<FORBIDDEN-VOCABULARY>
The words **trivial, straightforward, s-i-m-p-l-e, quick, easy, minor, single, just, only** are FORBIDDEN when classifying a user's request. Models use them to rationalize skipping a gate. Use objective phrasing: "limited scope", "well-specified", "single-file edit". The gates fire for every request; they exit fast when the spec is unambiguous. Entry is non-negotiable.
</FORBIDDEN-VOCABULARY>

## Gate 1 — Understanding gate (MANDATORY, every task)

Fires at the START. Confirms intent. Asks clarifying questions about ambiguous requirements. Does NOT ask about implementation strategy — that is Gate 2's job.

Assess complexity. Fire gate via `AskQuestion`. Wait for response.

### Complexity

| Signal | Level |
|---|---|
| One file, clear verb, no ambiguity | LOW |
| Multiple files, mostly clear, some assumptions | MODERATE |
| Architectural decision, vague input, visual attachments | COMPLEX |
| "Fix the thing" / "this doesn't work" / no specifics | COMPLEX |

### Gate behavior

| Level | AskQuestion calls | Prompt pattern | Options pattern |
|---|---|---|---|
| LOW | 1 | "Change X to Y in file Z. Proceed?" | "Yes, proceed" / "Let me clarify" |
| MODERATE | 1 | "I understood: (1) X, (2) Y, (3) Z. Correct?" | "Correct — proceed" / "Partially — some assumptions wrong" / "Let me rewrite" |
| COMPLEX | N | One `AskQuestion` per concern | 2-4 distinct options + "Other" for free-form |

Rules:
- Every question uses `AskQuestion`. Prose = failure.
- One concern per `AskQuestion` call. Never batch.
- Wait for user response before proceeding.

## Gate 2 — Plan-approval gate (MANDATORY, before dispatch)

Fires AFTER exploration has produced enough context to write a concrete plan, BEFORE the `implementer` (or any executor) subagent is dispatched.

The plan MUST be produced by `orchestrator` (or with `orchestrator` consulted). Main chat does NOT assemble the routing/dispatch plan on its own.

The plan MUST include an explicit **"Not in scope (YAGNI)"** section listing what this plan deliberately does NOT do.

Fire via a single `AskQuestion` presenting the plan as one option set:

| Option | Meaning |
|---|---|
| Approve as-is | Proceed to dispatch with plan as written. |
| Approve with modifications | User gives tweaks; follow-up `AskQuestion` confirms final shape. |
| Reject and rethink | Return to exploration or Gate 1. |
| Other | Free-form input. |

Rules:
- Present the plan in the `AskQuestion` body or the immediately preceding message.
- Include file paths, subagent types, dispatch flow, and "Not in scope".
- Do NOT dispatch any implementer/executor until this gate returns an approve variant.

### Attachment protocol

For any image, screenshot, Figma, or visual input:

1. Number and classify each: `Attachment 1: Figma mockup`, `Attachment 2: emulator screenshot`.
2. Translate to text: what elements, layout, colors, components you see.
3. State inferred intent: what you believe the user wants.
4. Save to `.cursor-session/attachments/{descriptive_name}.{ext}` via subagent.
5. Confirm with user via `AskQuestion` before proceeding.

## Checklist

Create `TodoWrite` entries for each applicable step, in order:

0. **Gate 1** — understanding gate. Wait for confirmation.
1. Explore project context. Dispatch `explore` subagent. Main chat does not read files.
2. Offer visual companion if upcoming questions are genuinely visual. Its own message, no other content.
3. Remaining clarifying questions via `AskQuestion`. One concern per call.
4. Propose 2-3 approaches with tradeoffs. Lead with recommendation.
4.5. **Outlier brainstorm** (conditional). IF step 4 produced ≥2 distinct approaches, load and follow the `outlier-brainstorm` skill in main chat (uses the design-patterns pack in-context; do **not** dispatch the removed `outlier` role). Append 2-3 alternative perspectives plus one "outlier take" before presenting the design. Skip if step 4 produced only 1 approach.
5. Present design in sections scaled to complexity. `AskQuestion` approve/revise after each section.
6. Write design doc via subagent to `docs/specs/YYYY-MM-DD-<topic>-design.md`. Commit via subagent.
7. Spec self-review via subagent: placeholders, contradictions, ambiguity, scope. Fix inline.
8. User reviews spec via `AskQuestion`. Options: "Approve — proceed" / "Request changes".
9. Invoke `orchestrator` to produce the concrete dispatch plan (skills to chain, subagents, flow, "Not in scope").
10. **Gate 2** — plan-approval gate via `AskQuestion`. Wait for approve.
11. Dispatch per the approved plan. Do not invoke implementation skills ahead of this step.

## Key rules

- Every question to user uses `AskQuestion`. Prose questions are forbidden.
- One concern per `AskQuestion` call.
- Both gates fire every task. Entry is non-negotiable.
- Delegate all file exploration to `explore` subagents via `paradius_dispatch`. Main chat does not read files directly during brainstorming.
- Routing/dispatch plan belongs to `orchestrator`, not main chat.
- YAGNI. Remove unneeded features. Plan MUST list "Not in scope".
- Propose 2-3 approaches when tradeoffs exist.
- Scale design section size to complexity.
- `outlier-brainstorm` applies in step 4.5 when divergence exists (≥2 approaches). Skip when there is only one approach.

## Visual companion

Offer ONCE if upcoming questions are genuinely visual:

> "Some of what we're working on might be easier to explain in a browser. I can put together mockups, diagrams, comparisons. This is token-intensive. Want to try it? (Requires opening a local URL)"

This offer is its own message. No other content. Wait for response.

Per-question decision:
- Browser: mockups, wireframes, layouts, side-by-side visual designs.
- Terminal: text decisions, tradeoff lists, scope choices, conceptual questions.

Full guide: `skills/brainstorming/visual-companion.md`.

## Red flags

STOP if you think:

| Thought | Action |
|---|---|
| "This is a focused change, I don't need the orchestrator" | FORBIDDEN. Invoke `orchestrator` for the Gate 2 plan. |
| "Plan is obvious, I'll skip Gate 2" | FORBIDDEN. Gate 2 is mandatory before dispatch. |
| "User said 'just do it', skip both gates" | Gate 1 compresses to one confirmation. Gate 2 still fires. |
| "Limited scope, no YAGNI section needed" | The plan MUST include "Not in scope". |

## Fast-exit criteria (testable)

Score the request against these five criteria (1 point each):

1. **Explicit output artifact**: the request names a file, PR, class, or literal code fragment.
2. **Measurable success criterion**: the request says "tests pass", "renders correctly", "returns X", or similar.
3. **No open design decision**: the request does not imply a trade-off (e.g. library choice, data model shape).
4. **One-file-or-one-module scope**: the change fits in one file or one tight module.
5. **No cross-cutting concern**: the change does not cross auth, migrations, release process, or schema boundaries.

If the score is **≥ 4/5**: Gate 1 may use **at most one** `AskQuestion` (confirm or clarify one gap), then emit `exit: fast-exit` and set `context.brainstorm_score = "fast"`. If **2–3/5**, ask only for the missing criterion(s). If **≤ 1/5**, run the full Gate 1 dialogue.

This does **not** skip `orchestrator`. Fast-exit only informs routing; Gate 2 (plan approval before executor dispatch) still applies unless policy in `orchestrator` explicitly compresses it for the matched route.

## Integration

- Routes to: `orchestrator` for the Gate 2 plan and dispatch.
- Uses: `explore` role via `paradius_dispatch` for file exploration; `outlier-brainstorm` skill (step 4.5) for divergent perspectives when ≥2 approaches are on the table.
