# Paradius P1 hardening — handoff

Context: P0 blockers and 5 P1 items are already fixed on the current branch. This document specifies 6 remaining P1 hardening tickets (plus 1 stretch) that another AI can pick up and implement independently. Every file path and line range below was verified against the current tree on 2026-04-20.

## Pre-flight (read once, applies to every ticket)

- Work in `paradius-cursor-plugin/`. All commands below assume that directory.
- Node 20+, pnpm 10+. `package.json#engines.node = ">=20"`.
- Verify green baseline before touching anything:

  ```bash
  pnpm install
  pnpm build
  pnpm lint
  pnpm test
  ```

- Every ticket must ship: code change + targeted unit tests under `tests/unit/` (`node:test` runner) + breadcrumb under `.cursor-session/breadcrumbs/NNN_<slug>.md` + green full suite.
- Do NOT edit `.plan.md` files, `docs/result/`, or this handoff doc.
- Tests are ESM `.mjs` files that import compiled output from `dist/` via the `./dist/*.mjs` barrels that `scripts/build.mjs` generates. Pattern: `import { foo } from "../../dist/lib/foo.mjs";`. Look at `tests/unit/cost-calc.test.mjs` for a template.
- Source of truth for the "what does `agents` see?" NDJSON log is `src/lib/logger.ts` (`logParadius`, `appendLog`). New audit events in this doc must go through `logParadius` with an `event` name and no free-form payload.

### Architectural invariant you MUST respect

`src/config/workspace/profiles.ts` and `src/config/workspace/capabilities.ts` are **orthogonal**:

- `PROFILES = ["simpl", "core"]` — **organization scope**. Picks which `assets/rules/simpl/` pack is loaded.
- `CAPABILITIES = { flutter, kotlin, spring, "simpl-spring" }` — **tech-stack flags**. Auto-detected from disk artifacts (`pubspec.yaml`, `build.gradle.kts` content, etc.). Picks which `assets/rules/<capability>/` pack is loaded per role tokens.

Do NOT collapse the two. Tickets below are written to add auto-detection to `profiles` (org scope) and leverage the existing `capabilities` for tech-stack defaults — they do not mix concerns.

---

## T1 — Profile auto-detection (org scope: simpl vs core)

### Why
A fresh Simpl repo with no `.paradius-profile` falls through to `core`, which means `resolveProfileRuleInclusions` never sets `includeSimpl = true` and the `assets/rules/simpl/` rule pack never ships to coordinators/executors. Developers currently must either `export PARADIUS_PROFILE=simpl` or hand-write the marker file. Profile auto-detect closes that gap for the thesis ("≥6 parallel dispatches, zero setup friction") without breaking the explicit-override contract.

Original spec listed `flutter-app`, `dart-sdk`, `kotlin-spring` as profile values — those are already handled by `CAPABILITIES` in `src/config/workspace/capabilities.ts` and must NOT be added to `PROFILES`. Scope T1 strictly to **simpl vs core org detection**.

### Where (verified 2026-04-20)
- `src/config/workspace/profiles.ts` (79 lines). Relevant symbols:
  - `PROFILES = ["simpl", "core"] as const` at L9.
  - `DetectionSource = "input" | "active_profile" | "env" | "marker" | "default"` at L12.
  - `detectProfile(cwd, env)` at L37–L60 — this is where auto-detect must slot in.
  - Current precedence: `PARADIUS_ACTIVE_PROFILE` > `PARADIUS_PROFILE` > `.paradius-profile` > `default=core` (L41–L59).
- `src/config/workspace/capabilities.ts` (110 lines). Reuse `hasSimplMarker` (L61–L64) — it already reads `group = "com.simplautomation"` and `com.simplautomation:simpl-*` coordinates from Gradle modules.
- `src/hooks/session-start.ts` at L35 calls `detectProfile(cwd, process.env)` and logs `profileSource` at L216. No changes needed there once `detectProfile` is extended.
- `tests/unit/profiles.test.mjs` and `tests/unit/profiles-resolve.test.mjs` — add table-driven cases; do not rewrite.
- Rule packs verified present in `assets/rules/`: `core/`, `simpl/`, `coordinator/`, `main/`, `flutter/`, `kotlin/`, `kotlin-simpl/`, `simpl-spring/`, `spring/`.

### What (exact change)
1. In `src/config/workspace/profiles.ts`, extend `DetectionSource` with `"auto"`.
2. Add a new non-exported function `async function autoDetectProfile(cwd: string): Promise<ProfileName | null>`. Returns `"simpl"` when any of the following are true, else `null`:
   - `hasSimplMarker(cwd)` from `capabilities.ts` is true (import it; do not inline the regex).
   - `package.json` at `cwd` exists and its `name` (or `name` inside workspaces root) starts with `simpl-`.
   - A file `.simplrc` exists at `cwd`.
   - The basename of `cwd` matches `/^simpl(-|$)/`.
   - Any `src/main/resources/application*.yml` (max one glob level) contains a line matching `^\s*name:\s*simpl` under a `spring.application.` parent. For this ticket, implement a conservative regex pass (`/^\s*name:\s*simpl[-a-z0-9]*\s*$/m`) on the file content; reading only top-level `src/main/resources/` is sufficient.
3. Insert auto-detect into `detectProfile` after the marker block (L57) and before the default return (L59):
   ```
   const auto = await autoDetectProfile(cwd);
   if (auto) return { profile: auto, source: "auto" };
   ```
4. The explicit-override contract MUST hold: `PARADIUS_ACTIVE_PROFILE`, `PARADIUS_PROFILE`, and `.paradius-profile` all take precedence — auto-detect only runs when all three are absent/invalid.
5. Update `QUICKSTART.md` §3 to say the marker is optional when a Simpl Gradle coordinate is detected; keep the explicit example as the recommended path.

### Test plan
Add `tests/unit/profile-auto-detect.test.mjs`. Use `node:test` + `fs.mkdtempSync(tmpdir(), "paradius-")` per case.

| case | setup | expected |
|---|---|---|
| env overrides auto | write `.simplrc`, set `PARADIUS_PROFILE=core` | `{ profile: "core", source: "env" }` |
| marker overrides auto | write `.simplrc` AND `.paradius-profile: core` | `{ profile: "core", source: "marker" }` |
| auto via `.simplrc` | touch `.simplrc` | `{ profile: "simpl", source: "auto" }` |
| auto via package.json | write `package.json` with `"name": "simpl-foo"` | `{ profile: "simpl", source: "auto" }` |
| auto via dirname | tmpdir suffixed `-simpl` (rename wrapper dir) | `{ profile: "simpl", source: "auto" }` |
| auto via gradle marker | write `settings.gradle.kts` + `build.gradle.kts` + a module `build.gradle.kts` with `group = "com.simplautomation"` | `{ profile: "simpl", source: "auto" }` |
| auto via spring yml | `src/main/resources/application-prod.yml` with `spring.application.name: simpl-orders` | `{ profile: "simpl", source: "auto" }` |
| empty repo → default | empty tmpdir | `{ profile: "core", source: "default" }` |
| invalid env falls through | `PARADIUS_PROFILE=banana`, nothing else | `{ profile: "core", source: "default" }` |

Also: re-run `tests/unit/profiles-resolve.test.mjs` — it must still pass unchanged.

### Acceptance criteria
- [ ] `detectProfile` precedence: `PARADIUS_ACTIVE_PROFILE` > `PARADIUS_PROFILE` > `.paradius-profile` > auto-detect > `"core"` default.
- [ ] `DetectionSource` union includes `"auto"`.
- [ ] `session-start` hook logs `profileSource: "auto"` when it fires (verified via NDJSON payload in a hook test).
- [ ] `pnpm lint && pnpm test` exit 0; no changes to `tests/unit/profiles-resolve.test.mjs` beyond additions.
- [ ] Breadcrumb: `role: implementer`, lists files changed, test count delta.

---

## T2 — Cross-over bench, single-model baselines + real fixtures

### Why
`scripts/bench/cross-over.mjs` uses hardcoded token constants and its "task-native" baseline is an Opus+Sonnet hybrid, not a single-model baseline, so the reader cannot answer "would this ticket have been cheaper on Opus-only?" or "on Sonnet-only?". The public thesis is "≥6 parallel dispatches beats single-model runs"; the bench must actually compute that.

### Where (verified)
- `scripts/bench/cross-over.mjs` (89 lines). Hardcoded constants at L14–L24; baselines at L26–L29; output template at L56–L66. Imports `dispatchCostUsd` from `../../dist/lib/cost-calc.mjs` at L6.
- `tests/fixtures/bench/tickets.json` (27 lines). Already contains `subtasks` values `1, 3, 6, 10, 15` — the claim "default N is 1" is partially wrong; `t-06`/`t-10`/`t-15` exist. **However** the per-subtask token constants in `cross-over.mjs` scale linearly, so they do not model the "parallel dispatches" axis. Ticket fixture schema must grow an explicit `dispatches` field.
- `src/lib/cost-calc.ts` (127 lines). New helpers already landed:
  - `dispatchCostAt(tokens, targetModelKey, prices)` at L61–L67.
  - `ticketLeverage(dispatches, actualParadiusCostUsd, prices)` at L95–L116.
  - `DEFAULT_MODEL_PRICES` at L6–L14 (keys: `OPUS`, `SONNET`, `SONNET_LIGHT`, `COMPOSER`).
- `src/lib/cost-config.ts` (50 lines): `readCostConfig(cwd)` at L27, `modelPricesForCalc(config)` at L37. Use these to pull prices at runtime instead of reimporting the constant.
- `package.json#scripts.bench:cross-over` already wired to `node scripts/bench/cross-over.mjs`.

### What (exact change)
1. Expand `tests/fixtures/bench/tickets.json` entry schema to:
   ```json
   { "id": "t-06", "subtasks": 6, "dispatches": 6,
     "dispatch_tokens": { "input": 8000, "output": 4000, "cacheRead": 0 },
     "planner_tokens": { "input": 12000, "output": 3000, "cacheRead": 0 },
     "main_tokens":    { "input": 5000,  "output": 3000, "cacheRead": 0 },
     "description": "..." }
   ```
   Add at least one fixture with `dispatches >= 6` (t-06 already has 6; keep it, add `t-08 / dispatches: 8` for headroom). `dispatches` is the count of parallel executor dispatches; it drives the baseline sum.
2. Rewrite `scripts/bench/cross-over.mjs`:
   1. Import `modelPricesForCalc`, `readCostConfig` from `../../dist/lib/cost-config.mjs` and `dispatchCostAt`, `ticketLeverage` from `../../dist/lib/cost-calc.mjs`. Remove all hardcoded token numbers.
   2. For each ticket fixture, compute a dispatch list: 1× main, 1× planner, `dispatches`× executor, each with its recorded token shape. Sum these dispatches at a single model to produce each baseline:
      - `OPUS_ONLY`  = Σ `dispatchCostAt(d, "OPUS", prices)` across all dispatches.
      - `SONNET_ONLY` = Σ `dispatchCostAt(d, "SONNET", prices)`.
      - `COMPOSER_ONLY` = Σ `dispatchCostAt(d, "COMPOSER", prices)`.
   3. Paradius mixed baseline: main on Opus, planner on Sonnet, executors on Composer (keep the role→model contract).
   4. Table columns: `ticket`, `dispatches`, `paradiusMixed`, `OPUS_ONLY`, `SONNET_ONLY`, `COMPOSER_ONLY`, `leverage×Opus`, `leverage×Sonnet`.
   5. Cross-over row: the smallest `dispatches` value where `paradiusMixed < OPUS_ONLY` AND `paradiusMixed < SONNET_ONLY` AND `paradiusMixed < COMPOSER_ONLY`. Report "no cross-over" if none.
   6. Output path unchanged: `docs/evidence/cross-over-report.md` at repo root (`paradius-cursor-plugin/../docs/evidence/cross-over-report.md`).
3. CI wiring: confirm `package.json#scripts.bench:cross-over` still works; no new script entry.

### Test plan
Add `tests/unit/bench-cross-over.test.mjs`:

| case | expected |
|---|---|
| fixtures parse | fixture file loads, every row has `dispatches >= 1`, at least one has `dispatches >= 6` |
| single-model baseline math | given fixed tokens × 3 models, asserted totals match `dispatchCostAt` sums to 4 decimals |
| report contains baselines | run the bench script in a subprocess with a tmpdir `cwd`, assert report contains `OPUS_ONLY`, `SONNET_ONLY`, `COMPOSER_ONLY`, `paradiusMixed` headers |
| cross-over detection | synthetic fixture where paradius mixed is strictly cheaper at `dispatches=6` → report names `t-06` as the cross-over row |

Do NOT assert absolute dollar amounts — assert ordering and presence only (prices change in `DEFAULT_MODEL_PRICES`).

### Acceptance criteria
- [ ] `pnpm bench:cross-over` exits 0; report file written.
- [ ] Zero hardcoded token constants inside `cross-over.mjs` (regex-check `/\b[0-9]{3,}_?[0-9]*\b/` within the script excluding the shebang line should fail).
- [ ] Fixture has at least one ticket with `dispatches >= 6`.
- [ ] New unit test green; no existing test regressed.

---

## T3 — Gated escape hatches for `paradius_session_complete`

### Why
`paradius_session_complete` currently accepts `outcome: "force-closed"` and `outcome: "user-closed"` with no evidence trail. A misbehaving Main can escape the reviewer/verifier gates by naming either outcome. That makes the `gates-passed` path — which enforces breadcrumb evidence + green pre-completion — trivially bypassable.

### Where (verified)
- `src/mcp-server/tools/paradius-session-complete.ts` (156 lines). Verified structure:
  - Zod input schema at L39–L43; error code union at L45–L51.
  - Outcome special-case at L92–L102: skips `RUNNING_DISPATCHES` when outcome is `force-closed` or `user-closed`.
  - `gates-passed`-specific evidence + pre-completion check at L104–L134.
  - Marker write at L136–L149.
- `src/lib/session-marker.ts`: `outcome` union at L27 already includes both values; schema does not currently require a reason/challenge.
- Logging: use `logParadius(cwd, { event, ...payload })` from `src/lib/logger.ts` (L224). NDJSON lives at `.cursor-session/logs/paradius.ndjson`.

### What (exact change)
1. Extend the input schema:
   ```
   InputSchema = z.object({
     session_id: z.string().min(1),
     outcome: z.enum([...]).optional(),
     note: z.string().optional(),
     reason: z.string().min(20).optional(),
     confirm_challenge_id: z.string().uuid().optional(),
   })
   ```
2. Add new error codes to `SessionCompleteError`: `"REASON_REQUIRED"`, `"NEEDS_USER_CONFIRM"`.
3. Feature flag: read `process.env.PARADIUS_ALLOW_ESCAPE_HATCHES === "true"`. When true, the gates below are bypassed. Default OFF. Document in `QUICKSTART.md` troubleshooting row.
4. Force-closed branch (add before L92):
   - If `outcome === "force-closed"` and flag is OFF:
     - If `reason` missing or shorter than 20 chars → return `{ ok: false, error: { code: "REASON_REQUIRED", message: "force-closed requires a reason >=20 chars" } }`.
     - Otherwise, before writing the marker, call `logParadius(cwd, { event: "session.force_close", sessionId, reason })`.
5. User-closed branch (add before L92):
   - If `outcome === "user-closed"` and flag is OFF:
     - Compute challenge dir `join(cwd, ".cursor-session", "close-challenges")`.
     - If `confirm_challenge_id` is absent OR `process.env.PARADIUS_CONFIRM_USER_CLOSE !== confirm_challenge_id`:
       - Generate a `crypto.randomUUID()` id, `await atomicWrite(join(challengeDir, id + ".json"), JSON.stringify({ session_id, created_at }))`, return `{ ok: false, error: { code: "NEEDS_USER_CONFIRM", message: "Set PARADIUS_CONFIRM_USER_CLOSE=<id> and retry", challenge_id: id } }`. (Extend the result union to allow this payload.)
     - Else: read the challenge file; if missing → `NEEDS_USER_CONFIRM` (regenerate). If present → consume: unlink it with `rm`, then proceed to marker write. `logParadius(cwd, { event: "session.user_close_confirmed", sessionId, challenge_id })`.
6. Preserve existing `gates-passed` and `other` paths untouched.

### Test plan
Extend `tests/unit/session-complete.test.mjs` (or add `session-complete-escape.test.mjs`):

| case | expected |
|---|---|
| `force-closed` without reason | `{ ok: false, code: "REASON_REQUIRED" }`, no marker written |
| `force-closed` with 10-char reason | `REASON_REQUIRED` (length gate) |
| `force-closed` with valid reason | marker written, NDJSON contains `"event":"session.force_close"` line |
| `user-closed` first call | `{ ok: false, code: "NEEDS_USER_CONFIRM", challenge_id: <uuid> }`, challenge file present |
| `user-closed` second call without env | still `NEEDS_USER_CONFIRM` |
| `user-closed` second call with `PARADIUS_CONFIRM_USER_CLOSE=<id>` | `{ ok: true }`, challenge file removed, NDJSON `session.user_close_confirmed` line |
| feature flag ON, no reason | `force-closed` succeeds without `reason` (back-compat for trusted local dev) |
| `gates-passed` path unchanged | existing assertions still pass |

### Acceptance criteria
- [ ] Two new error codes reachable from the code; existing codes unchanged.
- [ ] Audit entries land in `.cursor-session/logs/paradius.ndjson` via `logParadius`.
- [ ] `QUICKSTART.md` troubleshooting table grows two rows: one for `REASON_REQUIRED`, one for `NEEDS_USER_CONFIRM`.
- [ ] `pnpm test` green; chaos/load suites skipped unless already in CI.

---

## T4 — Auto-detect pre-completion command

### Why
`src/lib/pre-completion-config.ts` defaults to `pnpm test`. On Gradle/Flutter/Dart/Rust repos, the first `gates-passed` call fails with `PRE_COMPLETION_FAILED` until the user hand-writes `.paradius-precompletion.json`. Auto-detect removes the day-one friction without forcing a file into the repo.

### Where (verified)
- `src/lib/pre-completion-config.ts` (26 lines). Current state:
  - Schema at L5–L9.
  - `DEFAULT_PRE_COMPLETION_CONFIG = { command: "pnpm test", ... }` at L12–L16.
  - `readPreCompletionConfig(cwd)` at L18–L26: reads `.paradius-precompletion.json`, merges into defaults, falls back on any error.
- `src/hooks/session-start.ts` — does NOT currently surface the pre-completion command in the banner. `additional_context` lines are built at L193–L201.
- `src/mcp-server/tools/paradius-session-complete.ts` at L117 calls `readPreCompletionConfig(cwd)`.

Prerequisite note: this ticket can land independently of T1. Tech-stack detection here reuses the same signals as `src/config/workspace/capabilities.ts` — import `CAPABILITIES` directly.

### What (exact change)
1. Add non-exported `async function autoDetectCommand(cwd: string): Promise<string>` to `pre-completion-config.ts`. Return the first match:
   - `pubspec.yaml` exists → parse-free check: if file contains `flutter:` at column 0 (regex `/^flutter:\s*$/m`) → `"flutter test"`, else `"dart test"`.
   - `build.gradle.kts` or `build.gradle` at `cwd` → `"./gradlew test"`.
   - `Cargo.toml` at `cwd` → `"cargo test"`.
   - `go.mod` at `cwd` → `"go test ./..."`.
   - Default → `"pnpm test"`.
2. Refactor `readPreCompletionConfig`:
   - On explicit file success → current behavior unchanged (file wins).
   - On `readFile` throwing `ENOENT` → `{ ...DEFAULT_PRE_COMPLETION_CONFIG, command: await autoDetectCommand(cwd) }`. Any other error → current fallback (log-style silent `DEFAULT_PRE_COMPLETION_CONFIG`).
3. Expose a pure helper `export async function effectivePreCompletionCommand(cwd: string): Promise<{ command: string; source: "file" | "auto" | "default" }>` so the session-start banner can display it without running the command.
4. In `src/hooks/session-start.ts`, after L44 add:
   ```
   const pc = await effectivePreCompletionCommand(cwd);
   ```
   and push `\`precompletion: ${pc.command} (${pc.source})\`` into `contextLines` right before the closing `[/PARADIUS_ACTIVE]` marker (currently L201). Non-blocking: wrap in try/catch to keep the hook fail-open.
5. Update `QUICKSTART.md` step 3 troubleshooting row for "PRE_COMPLETION_FAILED" to note auto-detect and list the signals.

### Test plan
Add `tests/unit/pre-completion-autodetect.test.mjs`:

| case | setup | expected command |
|---|---|---|
| empty tmpdir | — | `pnpm test` |
| pubspec flutter | `pubspec.yaml` with `flutter:` block | `flutter test` |
| pubspec dart-only | `pubspec.yaml` without `flutter:` | `dart test` |
| gradle kts | `build.gradle.kts` present | `./gradlew test` |
| gradle groovy | `build.gradle` present | `./gradlew test` |
| cargo | `Cargo.toml` present | `cargo test` |
| go | `go.mod` present | `go test ./...` |
| explicit file wins | flutter project + `.paradius-precompletion.json` `{command: "make verify"}` | `make verify`, source=`file` |
| multi-signal | both `pubspec.yaml` (flutter) and `build.gradle.kts` | `flutter test` (flutter wins by precedence order) |

Also extend `tests/unit/hooks/session-start.test.mjs` with one case asserting the banner contains `precompletion: ` when a tmp flutter repo is set.

### Acceptance criteria
- [ ] `readPreCompletionConfig` behavior unchanged when `.paradius-precompletion.json` exists.
- [ ] Banner shows detected command + source.
- [ ] No file is ever written by auto-detect (ephemeral).
- [ ] `pnpm test` green.

---

## T5 — Binary default: `cursor-agent` with `agent` fallback

### Why
`src/dispatcher/print-client.ts` uses `"agent"` as the default binary, but `QUICKSTART.md` §1 tells users to install `cursor-agent`. A fresh install without the symlink blows up with `ENOENT → "agent CLI not found; run 'agent login' first"` — a confusing error that contradicts the docs.

### Where (verified)
- `src/dispatcher/print-client.ts` (176 lines):
  - `PrintClientOptions` at L21–L27 (no env override field).
  - Constructor default `command: opts.command ?? "agent"` at L57.
  - `spawn(this.opts.command, argv, ...)` at L96.
  - `ENOENT` error mapping at L137–L142.
- `QUICKSTART.md` §1 at L9–L19 already references `cursor-agent` and hints at the `agent` symlink.
- No existing helper resolves PATH binaries; add a thin wrapper.

### What (exact change)
1. Add `src/lib/which.ts` (new file) exporting `export async function whichBinary(name: string): Promise<string | null>`. Implementation: spawn `process.platform === "win32" ? "where" : "which"` with `[name]`, return stdout trim on exit 0, null otherwise. Keep it 20 lines or under.
2. Add `async function resolveAgentBinary(override?: string): Promise<{ command: string; source: "env" | "cursor-agent" | "agent" }>` at the top of `print-client.ts` (or in `src/dispatcher/resolve-binary.ts` for isolation — prefer a dedicated file). Precedence:
   1. `override` argument (comes from `PrintClientOptions.command` if caller passes it).
   2. `process.env.PARADIUS_CURSOR_AGENT_BIN` (trimmed non-empty).
   3. `whichBinary("cursor-agent")`.
   4. `whichBinary("agent")`.
   5. Throw `new Error("Paradius: neither 'cursor-agent' nor 'agent' found on PATH. See QUICKSTART §1.")`.
3. In `PrintClient.run`, resolve the binary **once** lazily inside `run()` (before the spawn at L96) and use it both for `spawn` and for the ENOENT message. Caller-provided `command` in constructor options still wins (back-compat: test fakes pass `"node"` etc.).
4. Logger: on resolution, call `this.opts.logger?.info("agent-binary", { path, source })` once per `run()`.
5. Update the ENOENT branch (L137–L142) to the new message format.

### Test plan
Add `tests/unit/resolve-agent-binary.test.mjs`:

| case | setup | expected |
|---|---|---|
| explicit override | `resolveAgentBinary("/custom/path")` | `{ command: "/custom/path", source: "env" }` with override path (or reclassify as `"override"` source) |
| env var set | `PARADIUS_CURSOR_AGENT_BIN=/foo/cursor-agent` | `{ command: "/foo/cursor-agent", source: "env" }` |
| cursor-agent on path | mock `whichBinary` to return `/usr/local/bin/cursor-agent` for `cursor-agent` only | `{ command: "/usr/local/bin/cursor-agent", source: "cursor-agent" }` |
| fallback to agent | mock `whichBinary` null for `cursor-agent`, `/usr/local/bin/agent` for `agent` | `{ command: "/usr/local/bin/agent", source: "agent" }` |
| neither on path | both `whichBinary` return null, env unset | throws with message containing `"QUICKSTART"` |

Mocking strategy: expose `whichBinary` as an injectable second arg of `resolveAgentBinary(override, whichFn = whichBinary)` so tests can inject fakes without monkey-patching.

### Acceptance criteria
- [ ] Fresh dev box with only `cursor-agent` installed dispatches successfully.
- [ ] `PARADIUS_CURSOR_AGENT_BIN` users unaffected (env precedence preserved).
- [ ] Error message references QUICKSTART.
- [ ] `pnpm test` green.

---

## T6 — Parse-skip silencioso de stdout no-JSON

### Why
`src/dispatcher/print-client.ts` silently drops every stdout line that isn't valid JSON: the parse loop at L108–L127 logs a `debug` entry and returns. A role that emits markdown-by-mistake ends the dispatch with zero events and the outer layer reports "success" with empty output. Main has no way to notice and users see nothing.

### Where (verified)
- `src/dispatcher/print-client.ts` L108–L127 — the `stdout.on("line", ...)` handler. Today's flow:
  - L117: `JSON.parse(line)` then `PrintStreamEventSchema.safeParse`.
  - L118–L120: on schema fail → `debug("schema-skip", { line: line.slice(0, 120) })`. Return.
  - L124–L126: on `JSON.parse` throw → `debug("parse-skip", { line: line.slice(0, 120) })`.
- L104: `let sawResult = false;` — the only signal currently used to detect empty runs.
- L153–L154: PrintRemoteError when `!sawResult`.

### What (exact change)
1. Add a bounded tail buffer to the `PrintClient` instance or local to `run()`:
   - `const nonJsonTail: string[] = [];`
   - Helper `pushTail(line)`:
     - Truncate the line to 2048 bytes (`Buffer.byteLength`, slice on UTF-8 code-unit boundary; `.slice(0, 2048)` is acceptable since strings are UTF-16 but cap byte size).
     - `nonJsonTail.push(line); if (nonJsonTail.length > 50) nonJsonTail.shift();`
2. Replace both `debug("schema-skip", ...)` and `debug("parse-skip", ...)` with:
   - Still log at `debug` level (keep current breadcrumb).
   - Call `pushTail(line)`.
3. On `child.once("exit", ...)` (L144):
   - If `code === 0 && sawResult && nonJsonTail.length > 0`:
     - `this.opts.logger.warn?.("non-json-stdout", { tail_count: nonJsonTail.length, tail_first_line: nonJsonTail[0]?.slice(0, 120) });` — use `error` level if `Logger` has no `warn` (current shape does not — use `error` with `event: "non-json-stdout.warn"` to avoid adding a method).
   - If `code !== 0` OR `!sawResult`: pass the tail as a new field on the emitted error. Extend `PrintRemoteError` with `readonly nonJsonTail?: string[]` (optional ctor arg).
4. Strict mode: if `process.env.PARADIUS_STRICT_JSON === "true"` AND `nonJsonTail.length > 0` AND `code === 0` AND `sawResult`, reject with `new PrintRemoteError("strict-json: non-JSON stdout present", stderr, nonJsonTail)` instead of resolving.
5. Surface the tail through the dispatcher terminal: check `src/lib/dispatch-terminal.ts` for the error field shape; include `non_json_stdout_tail` when the PrintRemoteError carries it.

### Test plan
Add `tests/unit/print-client-non-json.test.mjs`. Use the existing replay/record pattern (see `tests/unit/record-replay.test.mjs`) or spawn a tiny fixture script that prints mixed lines. Cases:

| case | stdout mix | exit | strict | expected |
|---|---|---|---|---|
| pure JSONL | valid lines only, result event | 0 | off | resolve, no warning entry |
| mixed tail captured | JSONL + "oops markdown" trailing | 0 | off | resolve; logger called with `non-json-stdout` event; tail has `["oops markdown"]` |
| pure markdown | no JSON at all, result absent | 0 | off | rejects with `PrintRemoteError`, `nonJsonTail` non-empty |
| non-zero exit with tail | mixed + exit 2 | 2 | off | rejects; error exposes tail |
| strict mode | mixed + exit 0 + result | 0 | on | rejects with `strict-json` message |
| tail bounded to 50 | emit 80 non-JSON lines | 0 | off | tail.length === 50, last 50 are retained |
| line truncation | one 5KB non-JSON line | 0 | off | stored line length ≤ 2048 |

### Acceptance criteria
- [ ] No silent loss: any non-JSON stdout produces either a warn-level log (success path) or surfaces in the error (failure path).
- [ ] `PARADIUS_STRICT_JSON=true` turns non-JSON into a dispatch error.
- [ ] `PrintRemoteError` carries `nonJsonTail` when non-empty.
- [ ] `pnpm test` green.

---

## T7 (stretch) — Hook-IO envelope Zod schema

### Why
`src/lib/hook-io.ts` at L12 does `JSON.parse(raw) as T` — a blind cast with no runtime validation. Hook-specific schemas (`McpDispatchStdinSchema`, `ShellStdinSchema`) validate the subset they care about, but the generic outer envelope is never validated. Malformed Cursor hook payloads crash downstream with unhelpful stacks. This closes the "partial F13" finding from the adversarial review.

### Where (verified)
- `src/lib/hook-io.ts` (33 lines): `readStdinJson<T>()` at L3–L13. The cast is on L12.
- `src/hooks/hook-schemas.ts` — existing hook-specific Zod schemas. Notice the Cursor hook stdin shape has fields `tool_name`, `tool_input`, `tool_output`, `cwd`, `session_id` — NOT `event/timestamp/payload`. The original ticket wording referred to the wrong envelope shape; defer to the real schema.
- Hook call sites (e.g. `src/hooks/before-mcp-dispatch.ts` L18–L19) already do `readStdinJson<unknown>()` then hand off to hook-specific parsing.

### What (exact change)
1. Add `src/lib/hook-envelope.ts` with:
   ```
   export const HookEnvelopeSchema = z.object({
     tool_name: z.string().optional(),
     tool_input: z.unknown().optional(),
     tool_output: z.unknown().optional(),
     cwd: z.string().optional(),
     session_id: z.string().optional(),
   }).passthrough();
   export type HookEnvelope = z.infer<typeof HookEnvelopeSchema>;
   ```
2. Refactor `readStdinJson` in `src/lib/hook-io.ts`:
   - New signature: `readStdinJson<T = HookEnvelope>(stream?, opts?: { schema?: z.ZodType<T> }): Promise<T>`.
   - When `opts.schema` is provided: parse through that schema after `JSON.parse`.
   - When `opts.schema` is absent: default to `HookEnvelopeSchema.parse(...)` (still returns `passthrough` — hook-specific schemas reparse downstream).
   - On Zod failure: throw `new Error("HOOK_ENVELOPE_INVALID: " + e.message)`. `emitError` already turns thrown errors into NDJSON.
3. Back-compat: every existing caller uses `readStdinJson<SomeShape>()` and then re-validates with its own Zod. They still get the (possibly looser) envelope and narrow from there.
4. Keep the empty-stdin branch (`if (!raw) return {} as T;`) — hook tests rely on it.

### Test plan
Add `tests/unit/hook-envelope.test.mjs`:

| case | stdin | expected |
|---|---|---|
| valid minimal envelope | `{"tool_name":"shell","tool_input":{}}` | parsed, `tool_name === "shell"` |
| extra fields passthrough | `{"tool_name":"shell","x":1}` | passes, `x` preserved |
| explicitly invalid | `{"tool_name":123}` | throws with message containing `HOOK_ENVELOPE_INVALID` |
| empty stdin | `""` | returns `{}` |
| custom schema wins | `{"foo":"bar"}` with `schema: z.object({foo:z.string()})` | returns `{foo:"bar"}` |

Re-run `tests/unit/hooks/*.test.mjs` — none should regress.

### Acceptance criteria
- [ ] No behavior change for well-formed input.
- [ ] Malformed stdin fails loudly with `HOOK_ENVELOPE_INVALID`.
- [ ] `HookEnvelopeSchema` exported from `src/lib/hook-envelope.ts`.
- [ ] `pnpm test` green; no new direct consumers of the schema outside `hook-io.ts` for this ticket.

---

## Definition of Done (all tickets)

- [ ] `pnpm build` exit 0
- [ ] `pnpm lint` exit 0
- [ ] `pnpm test` exit 0 (no new fails; skip count unchanged unless justified in the ticket's breadcrumb)
- [ ] Breadcrumb written under `.cursor-session/breadcrumbs/NNN_<slug>.md` with: `role: implementer`, root cause, file list, test count delta, lines-of-code delta
- [ ] No edits to `.plan.md`, `docs/result/`, or this handoff doc
- [ ] Each ticket shipped as one commit (or a linear stack); commit message references the ticket id (`T3: gate escape hatches …`)

## Open questions (resolved inline)

1. **Original spec mixed profiles with capabilities.** Resolved in T1's "Architectural invariant" section: profiles stay `{simpl, core}`; tech-stack detection lives in `capabilities.ts` and is already auto-detected. The adversarial review's "flutter-app / dart-sdk / kotlin-spring" as profile values would be a regression — do NOT implement.
2. **Fixture N claim.** The original review said "default N is 1"; actual `tests/fixtures/bench/tickets.json` already has `subtasks` up to 15. The real gap is that subtasks ≠ parallel dispatches. T2 fixes this by introducing an explicit `dispatches` field and baselines that sum it.
3. **Hook envelope shape.** Cursor's hook stdin shape is `{tool_name, tool_input, tool_output, cwd, session_id}`, not `{event, timestamp, payload}` as the original ticket claimed. T7 is written against the real shape.
4. **Line number drift tolerance.** `session-complete.ts` outcome branch is L92–L102 (special-case) + L116–L133 (`gates-passed` pre-completion). `print-client.ts` JSON parse loop is L108–L127. `hook-io.ts` blind cast is L12. All verified 2026-04-20.
