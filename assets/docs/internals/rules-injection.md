# Rules injection (Main vs coordinator vs executor)

Paradius loads markdown rules from `assets/rules/` based on **tier**, **profile**, **capabilities**, and **role**. Understanding this avoids duplicating content in the wrong tier folder.

## Pipeline

1. **Tokens** on the role (`ROLES_TABLE.rules`) declare which abstract bundles apply: `core`, optional `flutter?`, `simpl?`, etc.
2. **`resolveProfileRuleInclusions`** maps tokens + active profile + workspace capability flags to a set of directories (`flutter`, `simpl`, …).
3. **`loadRules`** concatenates pieces in order:
   - `core/` (stripped)
   - `main/` if tier is Main
   - `coordinator/` if tier is coordinator
   - capability directories (e.g. `flutter/`) when enabled
   - `simpl/` when profile token matches
4. **Plugin-updater exception**: for `tier === "coordinator"` and `role === "plugin-updater"`, append every `assets/docs/internals/*.md` file (frontmatter preserved).

## Main session

Uses `tier: "main"` — sees `core` + `main`, not `coordinator/` rules. Keeps IDE-wide guidance separate from nested coordinator prompts.

## Coordinators

Use `tier: "coordinator"` — sees `core` + `coordinator/` plus capability/profile slices. Planner and plugin-updater both use this tier with different rule tokens.

## Executors

Use `tier: "executor"` — sees `core` + capabilities; no `main/` or `coordinator/` content.

## Stripping

`.mdc` files for subagents have YAML frontmatter stripped for concatenation; Main may still consume raw `.mdc` where the IDE expects frontmatter.

## Adding internal knowledge

For plugin-updater only, place long-form internal docs in `assets/docs/internals/*.md`. They are concatenated automatically; keep filenames sortable and titles clear.
