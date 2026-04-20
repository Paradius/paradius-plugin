# Plugin Updater

**Announce at start:** "Using plugin-updater to [validate/modify/test] the plugin."

**Before any change:** Read `architecture-reference.md` in this skill directory for the complete plugin inventory, component formats, naming conventions, and capabilities catalog.

## The Update Cycle

Every plugin modification follows this cycle:

```
1. PROPOSE  — Draft change in _draft/ staging area
2. VALIDATE — Run structural validation (scripts/validate-plugin.sh)
3. REVIEW   — Optional adversarial review (see adversarial-protocol.md)
4. APPLY    — Copy from _draft/ to plugin, create git checkpoint
5. RELOAD   — User reloads Cursor window
6. TEST     — Run trace tests to verify correct activation
7. CONFIRM  — Pass? Done. Fail? Auto-revert + reload
```

Step 3 is optional — the user decides. Steps 5-7 only apply when synced to `~/.cursor/plugins/local/`.

Full protocol details: `update-cycle.md` (draft staging, apply flow, auto-revert, batch changes, breadcrumb checkpoints, summary integration).

## When to Use

Use when the user asks to:

- Create, modify, or delete plugin components (rules, skills, agents, commands, hooks, profiles)
- Add a new profile for a project/framework
- Run structural validation or trace tests
- Check plugin health or diagnose activation issues
- Understand how the plugin works internally

## Script Execution Protocol (CRITICAL)

**Never run scripts synchronously.** Long-running scripts block the agent and cause hangs. Always:

1. **Launch in background** — `block_until_ms: 0`
2. **Poll for completion** — Sleep 3s, read terminal file. No `exit_code` footer? Sleep with exponential backoff (3s → 6s → 12s), max 30s
3. **Parse results** — Look for `SUMMARY` line: `total=N passed=N failed=N warnings=N`
4. **Act on result** — `RESULT: PASS` → proceed. `RESULT: FAIL` → stop and report.

This applies to **all** script and subagent launches throughout the update cycle.

## Structural Validation

```bash
cd paradius-cursor-plugin && bash scripts/validate-plugin.sh
```

Checks 7 categories: manifest, rules, profiles, skills, cross-references, hook, content purity. See the script source for details.

## Behavioral Validation (Trace Tests)

After a Cursor reload, trace tests verify the correct plugin pipeline activated. See:

- `trace-format.md` — trace log format specification
- `trace-testing.md` — runner protocol (worker + validator subagent pattern)

Test cases live in `profiles/{name}/tests/test_cases.yaml`.

## Adversarial Review

Optional safety gate. Recommend for: new profiles, core rule changes, hook/resolver changes. Skip for: typos, test cases, single skill patches. Full protocol: `adversarial-protocol.md`.

## Content Purity Rules

**Banned words in core files:**

| Banned | Why | Use Instead |
|--------|-----|-------------|
| `simple` (any case) | Matches `simpl` in grep, false positives with profile name | straightforward, lightweight, minimal, accessible, clean, lean, compact |

**Profile isolation:**

- Core files (`rules/*.mdc`, `skills/*/SKILL.md`, `agents/*.md`) must never contain profile-specific terminology
- Profile files may reference their own profile name but not other profiles
- `profile-resolver.mdc` and `plugin-updater/` are exempt (they discuss the profile system)

The validation script enforces this automatically.

## Reference Files

| File | Contains |
|------|----------|
| `architecture-reference.md` | Plugin mechanics, inventory, component formats, naming conventions, capabilities catalog |
| `update-cycle.md` | Draft staging, apply flow, auto-revert, batch changes, breadcrumb checkpoints |
| `trace-format.md` | Trace log format specification |
| `trace-testing.md` | Trace test runner protocol (worker + validator pattern) |
| `adversarial-protocol.md` | Two-reviewer adversarial review protocol |
