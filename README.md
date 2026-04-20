# Paradius Cursor Plugin v2 (alpha)

New user? Start at [QUICKSTART.md](./QUICKSTART.md).

Paradius plugin v2 alpha. See `docs/plugin-refactor-v2/` for status and phased rollout.

## Docs sync

On every `sessionStart`, the plugin mirrors `paradius-cursor-plugin/assets/docs/paradius/*.md` into `<workspace>/.cursor/docs/paradius/`. Rules reference those synced paths so agents can `Read` them on demand.

- `.cursor/docs/paradius/` is **plugin-owned** — manual edits are overwritten on next sync. Files removed from the plugin source are deleted from the mirror.
- Add `.cursor/docs/paradius/` to the workspace `.gitignore` (one time):

  ```
  .cursor/docs/paradius/
  ```

- To force a sync manually: `pnpm paradius-sync-docs` (from anywhere inside the workspace).

## Install (any OS)

Prereqs: **Node.js 20+**. Optional: `cursor-agent` CLI for agent dispatches.

```bash
pnpm install
pnpm build
pnpm paradius-install
```

That copies the bundle to `~/.cursor/plugins/local/paradius-cursor-plugin/`. Cursor discovers it from there — reopen the IDE after first install.

### Dev loop

```bash
pnpm dev    # esbuild --watch + auto-resync on rebuild
```

### Health check

```bash
pnpm doctor
```

### Windows

Same three commands. Run from PowerShell, `cmd`, or WSL — all work. Node scripts resolve the install path via `os.homedir()`, so no configuration is needed.

### Headless / containerized use

The plugin has three surfaces; only one needs the Cursor IDE:

| Surface | Needs Cursor IDE? | How to run |
|---|---|---|
| IDE plugin (hooks) | yes | `pnpm paradius-install`, then open Cursor |
| MCP server (stdio) | no | `node dist/mcp-server.mjs` — consume from any MCP client |
| CLI | no | `node dist/paradius.mjs <cmd>` |

For containers or non-interactive servers:

- Set `PARADIUS_INSTALL_DIR=/opt/paradius` if `$HOME` is empty or unwritable (e.g. alpine as `nobody`).
- Set `PARADIUS_CWD=/workspace` to pin state dirs (`.cursor-session/`, `.cursor/docs/`) outside the repo.
- Set `CURSOR_API_KEY=...` for non-interactive `cursor-agent` auth.

No daemons, no long-lived processes. Every invocation is stateless between calls; state lives under `PARADIUS_CWD`.
