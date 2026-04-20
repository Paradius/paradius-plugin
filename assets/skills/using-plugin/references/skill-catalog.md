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
