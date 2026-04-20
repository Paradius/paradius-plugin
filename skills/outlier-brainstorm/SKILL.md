---
name: outlier-brainstorm
description: Use when brainstorming design alternatives; produces an out-of-the-box perspective grounded in 22 design-pattern mini-guides.
---

# outlier-brainstorm

This skill consumes the design-patterns knowledge pack to propose
perspectives **outside** the immediate domain. When invoked:

1. Read `references/design-patterns-index.md` to see which patterns are available.
2. For the given problem, pick 2–3 patterns from **different** categories
   (structural, behavioral, concurrency, functional, etc.).
3. For each, cite pattern + trade-off + boundary of applicability.
4. Offer one "outlier take": a pattern the user wouldn't normally reach for.

Output format: 4 bullets max, each ≤ 3 sentences. Cite the pattern file.

## Origin

Previously shipped as the `outlier` role (Sonnet tier, design-patterns
knowledge). Converted to a skill in plan K because consumption is pull,
not dispatch: the main session reads this skill and produces the
brainstorm output in-context, without spawning a subagent.
