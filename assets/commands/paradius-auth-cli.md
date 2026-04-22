---
description: Re-authenticate the cursor-agent CLI (logs out, then logs in fresh).
---

Re-authenticate the `cursor-agent` binary. Use when:

- `/paradius-whoami` reports `driftDetected: true` (CLI ≠ IDE).
- Dispatches fail with `CLI_RATE_LIMITED` or `CLI_UNAUTHENTICATED`.
- `cursor-agent` was just installed and has never been signed in.

## How this works

The Cursor IDE and CLI keep **separate OAuth sessions**. `cursor-agent login` opens an auth URL that inherits the user's current browser session — that is, **whichever account is signed in on `cursor.com`**. Therefore the flow is:

1. The user, in their browser, goes to `cursor.com` and confirms or switches to the correct account.
2. You run `logout` followed by `login` through the Shell tool.
3. `login` prints an OAuth URL. You show it to the user as a clickable link.
4. The user opens it, approves (browser is already on the correct account), the CLI receives the callback, and the process exits.
5. Run `/paradius-whoami` to verify.

## Step 1 — Ask the user to confirm the account in their browser

Tell them literally:

> Before we start: open `cursor.com` in your browser and confirm you are signed in as the account you want the CLI to use. If not, switch there first (avatar menu → switch account). Let me know when you are ready.

**Do not proceed until you get confirmation.** Skipping this step re-authenticates the wrong account.

## Step 2 — Logout

Run logout with `full_network` (the CLI clears tokens locally and notifies the backend):

```
Shell tool:
  command: cursor-agent logout
  required_permissions: ["full_network"]
  block_until_ms: 15000
```

Wait for it to finish. Expected output: something like `Logged out` or a silent exit 0. If it fails with exit ≠ 0, report to the user and abort.

## Step 3 — Login (background, capture the URL)

```
Shell tool:
  command: NO_OPEN_BROWSER=1 cursor-agent login
  required_permissions: ["full_network"]
  block_until_ms: 0
```

`NO_OPEN_BROWSER=1` prevents the CLI from trying to open a browser inside the sandbox (which would fail). The process prints an OAuth URL to stdout, e.g. `https://cursor.com/loginDeepControl?...` or `https://authenticator.cursor.sh/...`.

Use `AwaitShell` with a regex that matches the URL (e.g. `https?://[^\s]+cursor\.(com|sh)[^\s]*`) and a short timeout (5–10s) to capture it as soon as it appears.

## Step 4 — Show the URL to the user as a link

Copy the URL from the output and present it in your response as a clickable markdown link:

> Open this link to finish signing in: [Complete login in browser](PASTE_URL_HERE)
>
> The CLI is waiting in the background. Once you approve in the browser, the callback completes automatically and I will pick it up.

## Step 5 — Wait for the process to exit

Call `AwaitShell` again (same task) with a success pattern (`Login successful` or similar) and a 3–5 minute timeout (the user may take a while to click). If it times out, ask whether to cancel or keep waiting.

If it exits with a non-zero code, capture the last lines of output, show them to the user, and suggest `/paradius-auth-cli` again.

## Step 6 — Verify

```
Shell tool:
  command: pnpm -s paradius-whoami --json
  required_permissions: ["full_network"]
```

Parse the JSON. Check:

- `authenticated: true`
- `identityResolved: true`
- `driftDetected: false` (or `null` when Cursor has no scope file)
- `email` matches what the user expected

If everything is green: tell the user "CLI is now signed in as `<email>`, drift resolved". If drift is still present, the user re-authenticated the wrong account — go back to Step 1 and emphasize that the account on `cursor.com` must match **before** clicking the URL.

## Step 7 — Retry the original dispatch (only if you ask)

If you got here from a dispatch that failed (`CLI_RATE_LIMITED` / `CLI_UNAUTHENTICATED`), **ask** the user whether they want to retry it now. Do not retry automatically.
