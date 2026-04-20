# How to add a role

Follow these steps when introducing a new Paradius role (executor or coordinator).

## 1. Choose tier and model

- **Executor**: single-shot work; default model often `COMPOSER` for speed, or `SONNET` for heavier tasks.
- **Coordinator**: may re-dispatch nested agents; must include the `paradius` MCP in `mcps` (enforced in `src/config/roles/index.ts`).

## 2. Edit the roles table

Open `src/config/roles/data.ts` and add an entry to `ROLES_TABLE`:

- `tier`: `"executor"` | `"coordinator"`
- `model`: `COMPOSER` | `SONNET` | `SONNET_LIGHT` (see `CLI_MODEL_IDS`)
- `mcps`: string list (`"paradius"` required for coordinators; optional `context7`, `dart`, etc.)
- `sandbox`: `"enabled"` | `"disabled"`
- `rules`: rule tokens (e.g. `["core", "flutter?"]`) — see rule-tokens schema
- `default_intent`: `"read"` | `"modify"` | `"ambiguous"`
- Optional: `max_dispatches_per_session`, `permission_policy`, `body_path`, `knowledge_docs`, `git_scope`, `dev_repo_only` for special coordinators

## 3. Schema

`RoleConfigSchema` in `src/config/roles/schema.ts` must accept every field you add. Run `pnpm build` — zod validation runs at import time in `src/config/roles/index.ts`.

## 4. Agent body (coordinators)

If the role needs a dedicated system/body file, add `assets/agents/<role>.md` and set `body_path` in data. Tooling or docs should reference that path consistently.

## 5. Tests

- Extend `tests/unit/roles.test.mjs` if the roster count or invariants change.
- Add unit tests for any new runtime module (dispatcher, lifecycle).

## Checklist

- [ ] Entry added to `ROLES_TABLE` with valid tokens and MCPs
- [ ] Coordinator includes `paradius` in `mcps`
- [ ] No Opus model alias in roles (nested Opus is blocked elsewhere)
- [ ] `pnpm build` and `pnpm test` pass
