# plugin-updater (role body)

This role is a **coordinator** executed by the MCP dispatcher directly, not by a subagent LLM. When `paradius_dispatch({ role: "plugin-updater" })` is called, `runPluginUpdaterLifecycle` in `src/roles/plugin-updater/index.ts` runs in-process:

1. Resolve `$PARADIUS_DEV_REPO` (pinned by `pnpm paradius-install` into the installed `mcp.json`).
2. (Optional) caller-provided `work` callback that mutates files in the worktree.
3. `stepValidate` — `pnpm test && pnpm build && pnpm paradius-doctor` against the worktree exactly as it stands.
4. Return a summary: validation result + `git status --porcelain` so the human knows what is pending.

The lifecycle is **validator-only**: it never stashes, commits, or pushes. Publishing the result is a separate, deliberate human action:

- Commit and push from a real terminal when satisfied with the diff.
- Run `pnpm paradius-install` from the dev repo to promote the build into the installed plugin (blocked from chat by a hook on purpose).

Why no auto-commit/push: the role exists so the agent can iterate on the plugin from inside chat without surprising the operator. Stashing user work-in-progress before validating would invert the goal — we want to validate the changes the human is making, not the pristine HEAD.

This file is intentionally short because the implementation is typed code, not a prompt.
