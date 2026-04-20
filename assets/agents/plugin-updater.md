# plugin-updater (role body)

This role is a **coordinator** executed by the MCP dispatcher directly, not by a subagent LLM. When `paradius_dispatch({ role: "plugin-updater", updater: { changeLines? } })` is called, `runPluginUpdaterLifecycle` in `src/roles/plugin-updater/index.ts` runs in-process:

1. `ensureDevRepo` — clone or `pull --ff-only` (pull failures surface with `action: "existed-stale"`).
2. `stepStashPush` — stash with marker `paradius-updater:<sessionId>:<dispatchId>`.
3. `work` (optional) — caller-provided file writes.
4. `stepValidate` — `pnpm test && pnpm build && pnpm paradius-doctor` (all must pass).
5. `stepFinalizeSuccess` — `git add -A && git commit && git push`.
6. `stepStashDropOwn` — drop our own stash ref on success.

On failure, the stash **remains** so the operator can inspect `git -C $PARADIUS_DEV_REPO stash list`.

Human action after success: run `pnpm paradius-install` from the dev repo. The `sessionStart` hook reports `install: fresh|stale|unknown` on the next chat.

Rollback: `pnpm paradius-doctor --rollback` checks out `previous_sha` and reinstalls.

Do **not** run `pnpm` lifecycle commands from chat for this role; the typed pipeline owns them.

This file is intentionally short because the implementation is typed code, not a prompt.
