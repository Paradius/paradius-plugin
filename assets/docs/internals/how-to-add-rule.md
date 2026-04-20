# How to add a rule (.mdc)

Rules live under `assets/rules/` in tier-specific folders. The loader strips YAML frontmatter when concatenating for subagents.

## 1. Pick a tier folder

- **`core/`** — always loaded for every tier (after stripping frontmatter).
- **`main/`** — only when `tier === "main"` (IDE main session).
- **`coordinator/`** — only when `tier === "coordinator"`.
- **`flutter/`**, **`simpl/`** — included when the role’s rule tokens and workspace capabilities/profile match (see `resolveProfileRuleInclusions` in `src/lib/rule-loader.ts`).

## 2. Create the file

- Use a sortable name, e.g. `10-my-topic.mdc`.
- Include minimal YAML frontmatter if you need metadata; body is what the model sees (after strip).

Example:

```md
---
description: Short summary for humans
---
# Title

Prose instructions for the model.
```

## 3. Wire tokens (executors / coordinators)

Roles reference abstract tokens like `flutter?` or `simpl?` in `ROLES_TABLE`. Adding a new *capability* folder may require extending `CapabilityFlags` and detection in `src/config/workspace/capabilities.ts`.

## 4. Tests

- `tests/unit/rule-loader.test.mjs` and `rule-loader-tier.test.mjs` cover inclusion behavior; add cases when changing tier logic.
- Run `pnpm test` after moving or renaming rules.

## Checklist

- [ ] File placed in the correct tier/capability directory
- [ ] Frontmatter valid; content clear for the intended tier
- [ ] Role tokens updated if the rule targets a new profile/capability
- [ ] Tests updated if loader expectations change
