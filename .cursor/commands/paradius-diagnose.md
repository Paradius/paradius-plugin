---
description: Run Paradius integration health checks and report structured results.
---

Run the plugin's automated diagnostics. **Do not change code** in this turn unless the user asks; collect evidence and summarize.

## Step 1 — Context the probes cannot see (agent-only)

Answer from your visible context where applicable:

1. `[PARADIUS_ACTIVE]` … `[/PARADIUS_ACTIVE]` — present? If yes, paste the block.
2. `[PARADIUS_MAIN_RULES]` … present?
3. `<EXTREMELY_IMPORTANT>` referencing `using-plugin` — present?
4. Any `session_id` / `PARADIUS_SESSION_ID` / `session_id=` visible?
5. If the runtime exposes a real Cursor chat id, note it separately (optional).

## Step 2 — Headless probes

From the plugin root:

```bash
cd paradius-cursor-plugin && pnpm -s paradius-diagnose --json
```

The Shell tool may need **full network** if your environment restricts `node` spawning; if JSON is invalid or `dist/` is missing, report **blocked** and stop.

Parse stdout JSON: for each `results[i]`, read `id`, `status`, `summary`, `severity`, `nextStep`.

- `report_path` points to a markdown artifact with per-probe evidence; cite the path, do not paste the whole file.

## Step 3 — Correlate with Step 1

Some probes only assert **hook emit** (e.g. director injection, `session-start` field shapes). If a probe is `pass` but you never see the corresponding block in Step 1, call out **delivery vs emit**: the hook may be correct while Cursor did not surface the content.

## Step 4 — Report

| Probe id | Severity | Probe status | Delivery note | Evidence (one line) | Next step |
|---|---|---|---|---|---|

- **Probe status**: `pass` / `fail` / `unknown` / `skipped` / `blocked`.
- **Delivery note**: for emit-only checks, your Step 1 observation; otherwise `n/a`.

Close with:

```
report_path: <path from JSON>
plugin_root: <plugin_root from JSON>
install_dir: <install_dir from JSON>
```

Do not run `pnpm build` or `pnpm paradius-install` unless the user explicitly wants that.

### Filtering a single probe (optional)

```bash
pnpm -s paradius-diagnose --probe <slug> --json
```

Use the probe `id` from failures (e.g. `mcp-hook-cwd-resolution`). Legacy `bug-01` … `bug-21` and numeric `01` … `21` are still accepted for compatibility.
