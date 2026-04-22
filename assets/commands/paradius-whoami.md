---
description: Inspect the cursor-agent CLI identity and auto-detect drift vs the IDE account.
---

Run `pnpm paradius-whoami` from the plugin root (`paradius-cursor-plugin`) and report the result as-is. If the workspace does not have the plugin at that path, try `node paradius-cursor-plugin/dist/bin/whoami.mjs` or `pnpm -C paradius-cursor-plugin paradius-whoami`.

This tool compares **the email the CLI is signed in as** against **the email the IDE is signed in as**, and reports drift when they do not match. The IDE email is read directly from Cursor's own on-disk state (`sentry/scope_v3.json`) — it is ground truth, updated live when the user switches accounts from the IDE UI, independent of this plugin.

## Step 1 — Run with full network

**Critical.** `cursor-agent status --format=json` needs to reach the Cursor backend (`api.cursor.com`) to resolve the CLI email. That endpoint is **not on the Shell tool's default sandbox allowlist**. Without full network the output will be `identityResolved: false` with the message `"Logged in (unable to fetch user details)"`.

Invoke the Shell tool with `required_permissions: ["full_network"]`:

```bash
cd paradius-cursor-plugin && pnpm -s paradius-whoami --json
```

If the sandbox does not allow requesting `full_network`, ask the user to run it in their own terminal.

## Step 2 — Interpret the output

Key JSON fields:

- `email` — the CLI account (the `cursor-agent` binary).
- `ideEmail` — the IDE account, read from Cursor itself.
- `ideSource` — where `ideEmail` came from. `sentry-scope` = ground truth (ideal). `active-session-registry` = fallback from the session-start hook. `env` = environment variable (rare).
- `driftDetected` — `true` when CLI ≠ IDE, `false` when they match, `null` when comparison is not possible.
- `identityResolved` — `true` when the CLI resolved an email (or userId). `false` when tokens are valid but the backend did not return userInfo.

Decision matrix:

| `driftDetected` | `identityResolved` | Meaning | Action |
|---|---|---|---|
| `false` | `true` | CLI ≡ IDE. All aligned. | None. Report `email` and continue. |
| `true` | `true` | **Drift detected.** CLI runs against a different account than the IDE. Explains `CLI_RATE_LIMITED` while the IDE still shows quota. | Go to Step 3. |
| `null` | `true` | CLI resolved but Cursor does not have a readable `scope_v3.json` (custom install, unusual path). | Ask the user to compare by eye against the IDE profile. |
| `null` | `false` | Network blocked (see Step 1). | Retry with `full_network` or from the user's terminal. |
| — | — | `authenticated: false` → CLI not signed in. | Suggest `/paradius-auth-cli`. |
| `ok: false` | — | Binary missing or invocation error. | Report `error` and stop. |

**Do not conclude "all good" just because `identityResolved=true`.** Check `driftDetected` explicitly before giving the green light.

## Step 3 — When drift is detected

Show the user the diff exactly as it appears:

> **Identity drift detected.**
> - IDE: `<ideEmail>`
> - CLI: `<email>`
>
> Dispatches are running against the CLI account, not the IDE account. That explains `CLI_RATE_LIMITED` while the IDE quota still looks full.

Recommended action: run `/paradius-auth-cli` (it drives the whole flow for the user, only needing a single browser click). This is the preferred path — do not send the user to the terminal.

If the user prefers to do it by hand: `cursor-agent logout && cursor-agent login` in their terminal, **after** confirming on `cursor.com` that the browser is on the correct account.

Do not modify code or dispatch anything. This command is diagnostic only.
