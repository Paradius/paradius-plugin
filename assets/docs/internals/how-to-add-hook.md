# How to add a Cursor hook

Hooks are Node scripts built from `src/hooks/<name>.ts` into `dist/hooks/<name>.mjs` and registered for Cursor to run at specific lifecycle events.

## 1. Implement the hook

Create `src/hooks/<name>.ts`:

- Read stdin JSON if the hook protocol expects it (see existing hooks for patterns).
- Exit with code `0` on allow, non-zero on deny (policy hooks).
- Keep logic deterministic; avoid network calls unless explicitly required.

## 2. Register in `hooks/hooks-cursor.json`

The plugin’s `hooks/hooks-cursor.json` (installed beside the MCP entry) must list the hook with the correct Cursor event name and script path. Mirror changes in the repo template used by `paradius-install`.

## 3. Build

Add the filename to the `hooks` array in `scripts/build.mjs` so esbuild emits `dist/hooks/<name>.mjs`.

## 4. Tests

Add a unit test under `tests/unit/hooks/` that spawns `node dist/hooks/<name>.mjs` with fixture stdin/env and asserts exit code and stderr/stdout as needed. Follow `session-start.test.mjs` or `before-mcp-dispatch.test.mjs` as templates.

## 5. Doctor

If the hook enforces new invariants, extend `scripts/paradius-doctor.mjs` (or shared checks) so installs surface misconfiguration early.

## Checklist

- [ ] Source file under `src/hooks/`
- [ ] Entry in `scripts/build.mjs` `hooks` list
- [ ] `hooks/hooks-cursor.json` updated for consumers
- [ ] Unit test with subprocess
- [ ] `pnpm build` / `pnpm test` green
