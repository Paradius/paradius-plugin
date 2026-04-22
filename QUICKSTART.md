# Paradius — Quickstart

First real ticket through Paradius, end to end, in ~10 minutes. Deep-dive reference lives in [`assets/docs/paradius/OVERVIEW.md`](./assets/docs/paradius/OVERVIEW.md).

## 1. Prerequisites (2 min)

- **Node.js 20+** and **pnpm 10+**. Install via [nvm](https://github.com/nvm-sh/nvm) (`nvm install 20`) and [pnpm](https://pnpm.io/installation) (`corepack enable && corepack prepare pnpm@latest --activate`).
- **Cursor IDE** installed and signed in.
- **`cursor-agent` CLI on PATH** (needed by `paradius_dispatch`). Verify:

  ```bash
  cursor-agent --version
  ```

  If your binary is named `agent` instead, symlink it:

  ```bash
  ln -s "$(command -v agent)" ~/.local/bin/cursor-agent
  ```

- **Headless / CI only**: set `CURSOR_API_KEY` for non-interactive auth. See [README](./README.md#headless--containerized-use) for scope.

## 2. Bootstrap the plugin and your repo (3 min)

From the `paradius-cursor-plugin/` directory:

```bash
cd /path/to/paradius-cursor-plugin
pnpm bootstrap --workspace /path/to/your/repo
```

This runs `pnpm install`, `pnpm build`, `pnpm paradius-install`, writes `.paradius-profile` and `.paradius-precompletion.json` at your repo root when missing, appends `.cursor/docs/paradius/` to `.gitignore` when needed, then runs `pnpm doctor`. When the plugin folder is named `paradius-cursor-plugin` and lives directly under your repo root, you may omit `--workspace` and the parent directory is used automatically.

Copies the bundle to `~/.cursor/plugins/local/paradius-cursor-plugin/`. Cursor discovers it from there — **reopen the IDE** after first install so hooks load.

Use `pnpm bootstrap --skip-install` in CI when dependencies are already installed, or `pnpm bootstrap --skip-workspace` when you only want plugin build/install/doctor.

Valid profile values are `simpl` and `core` (defined in [`src/config/workspace/profiles.ts`](./src/config/workspace/profiles.ts)). Bootstrap picks `simpl` when Gradle settings plus a root build file exist and any `build.gradle*` under the repo declares `com.simplautomation` coordinates; otherwise `core`. Override anytime by editing `.paradius-profile` at the repo root.

Pre-completion defaults to `./gradlew test`, `flutter test`, `dart test`, `pnpm test`, or `cargo test` based on manifests; edit `.paradius-precompletion.json` if your gate command differs. Schema: `command` (string, required), `timeout_ms` (int ms, bootstrap writes `1800000`), `required` (bool, default `true`). Source: [`src/lib/pre-completion-config.ts`](./src/lib/pre-completion-config.ts).

## 3. First dispatch (3 min)

1. Open Cursor in the target repo.
2. In the chat side-panel, confirm the context block starts with `[PARADIUS_ACTIVE]` and shows `profile=simpl` (or `core`). If it is missing, the `sessionStart` hook did not fire — **reopen Cursor**.
3. Paste a concrete ticket prompt, for example:

   ```
   Add endpoint POST /orders/:id/refund to this service.
   Include tests, migration, and open a merge-ready PR.
   ```

4. The Main session (Opus) will route through `paradius_dispatch`, spawning coordinators and executors. Do not specify models — the role→model mapping is contractual (see OVERVIEW §3, §5).
5. Destructive shell actions (`git push --force`, `reset --hard`, …) will be **asked** or **denied** by the shell policy. That is expected behavior — approve only what you intend.

You can also ask the agent `open the dashboard` or `paradius dashboard status` — under the hood the `paradius_dashboard` tool runs the server detached and hands you back a tokenized URL. `pnpm paradius-analytics` still works if you prefer starting it from the terminal.

## 4. Close the ticket cleanly (1 min)

- The Main calls `paradius_session_complete({ session_id, outcome: "gates-passed" })` when everything is merge-ready.
- `gates-passed` requires **all** of:
  - ≥1 `code-reviewer` breadcrumb on disk,
  - ≥1 `verifier` breadcrumb on disk,
  - the pre-completion command (see §2) exits `0`,
  - no dispatch still in `running` state.

  If any condition fails, close is rejected with a specific error code (`NO_GATE_EVIDENCE`, `PRE_COMPLETION_FAILED`, `RUNNING_DISPATCHES`). Source: [`src/mcp-server/tools/paradius-session-complete.ts`](./src/mcp-server/tools/paradius-session-complete.ts).

- Inspect the receipt:

  ```bash
  pnpm paradius-analytics
  ```

  Opens the local dashboard on `127.0.0.1`. Navigate to the **Ticket cost** tab → your session lists `Leverage ×Opus` and `Leverage ×Sonnet` vs. this run's actual spend.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `cursor-agent: command not found` | Install the CLI, or symlink from `agent` (see §1). |
| Chat shows no `[PARADIUS_ACTIVE]` block | `sessionStart` hook did not fire — fully close and reopen Cursor. |
| Profile detected as `core` when you wrote `simpl` | Confirm `.paradius-profile` is at the **repo root** (same level as `.git/`) and contains exactly `simpl` on the first line. Env override: `PARADIUS_ACTIVE_PROFILE=simpl`. |
| `paradius_session_complete` returns `PRE_COMPLETION_FAILED` | The pre-completion command failed (defaults are auto-detected: `flutter test` / `dart test` from `pubspec.yaml`, `./gradlew test` for Gradle, `cargo test`, `go test ./...`, else `pnpm test`; override with `.paradius-precompletion.json`). Run it manually, fix, retry. If you want it non-blocking, set `"required": false` (warning only). |
| `paradius_session_complete` returns `NO_GATE_EVIDENCE` | Main skipped `review-gates`. Dispatch `code-reviewer` and `verifier` first, then close. |
| `REASON_REQUIRED` on `force-closed` | Provide `reason` with at least 20 characters, or set `PARADIUS_ALLOW_ESCAPE_HATCHES=true` for trusted local dev only. |
| `NEEDS_USER_CONFIRM` on `user-closed` | Set env `PARADIUS_CONFIRM_USER_CLOSE` to the returned `challenge_id` and pass `confirm_challenge_id` with the same `uuid` on the next call, or set `PARADIUS_ALLOW_ESCAPE_HATCHES=true` to bypass. |
| `paradius_dispatch` returns `BUDGET_EXCEEDED` | Session hit the dispatch cap (default 10). Reset by starting a new Cursor chat, or raise the cap in `paradius.yaml` (see OVERVIEW §14). |
| Main tries `pnpm paradius-install` | Always denied from chat by design. Run it yourself in a terminal. |

## Direct mode / bypass

Use MCP tool `paradius_bypass` with `action: "on" | "off" | "status"`. `on` writes `.cursor-session/bypass/<session-id>.json` so hooks allow direct Shell/Read/Edit (and Task/agent) until TTL; default TTL 15 min, max 60 via `ttl_minutes`. `before-read-file-secrets` stays on. Example: tell the Main "/paradius off for 10 min to rebase" so it calls `paradius_bypass({ action: "on", ttl_minutes: 10, reason: "rebase" })`; end early with `action: "off"`.

## What next?

- Full reference: [`assets/docs/paradius/OVERVIEW.md`](./assets/docs/paradius/OVERVIEW.md) — roles, hooks, flows, invariants, env vars.
- Architecture internals: [`assets/docs/internals/architecture.md`](./assets/docs/internals/architecture.md).
- Dev loop: `pnpm dev` (esbuild watch + auto-resync).
