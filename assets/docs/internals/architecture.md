# Paradius plugin architecture

This document orients contributors who change the plugin source in `$PARADIUS_DEV_REPO`.

## Layout

| Area | Path | Role |
|------|------|------|
| MCP server | `src/mcp-server/` | Tools exposed to Cursor (e.g. dispatch). |
| Hooks | `src/hooks/` | Cursor lifecycle scripts; compiled to `dist/hooks/`. |
| Dispatcher | `src/dispatcher/` | Nested agent runs, prompts, permissions. |
| Shared libs | `src/lib/` | Rule loading, breadcrumbs, atomic writes, **dev repo** helpers. |
| Role orchestration | `src/roles/` | Coordinator lifecycles (e.g. `plugin-updater`). |
| Config | `src/config/` | Roles table, workspace models, profiles, tokens. |
| Rules (source) | `assets/rules/` | Tiered `.mdc` rules: `core/`, `main/`, `coordinator/`, profiles. |
| Agent bodies | `assets/agents/` | Markdown bodies referenced by coordinator roles. |
| Scripts | `scripts/` | Build, install, doctor, dev entrypoints. |

## Data flow (high level)

1. **Cursor** invokes a hook or the user runs a CLI/MCP tool.
2. **Hooks** (optional) enforce policy before expensive work (e.g. deny nested Opus, token caps).
3. **MCP** exposes `paradius_dispatch` and related tools.
4. **Dispatcher** resolves role config, loads rules via `rule-loader`, runs the agent subprocess.
5. **Subagent** (executor or nested coordinator) performs the task with injected rules.

## Tier placement

- **Main IDE** session: `tier: main` — loads `core/` + `main/`, not coordinator-only rules.
- **Coordinator** (e.g. planner, plugin-updater): `tier: coordinator` — loads `core/` + `coordinator/` (+ capability/profile folders per role tokens).
- **Executor**: `tier: executor` — loads `core/` + capability folders; no `main/` or `coordinator/` folders.

The `plugin-updater` coordinator additionally concatenates `assets/docs/internals/*.md` into context (see `loadRules` when `role === "plugin-updater"`).

## Build output

TypeScript is compiled with esbuild to `dist/`, preserving a layout suitable for `node dist/...`. The install script copies artifacts into the Cursor plugin directory; doctor checks parity and paths.
