# Validation commands (plugin-updater gate)

Before any commit in `$PARADIUS_DEV_REPO`, the **plugin-updater** lifecycle runs three commands in order. All must exit successfully (`code === 0`).

## 1. `pnpm test`

Runs the package test suite (unit + integration scripts as defined in `package.json`). This catches regressions in hooks, dispatcher, rule loading, and MCP tooling.

**Failure:** fix failing tests or adjust code; do not commit with a red test run.

## 2. `pnpm build`

Compiles TypeScript via esbuild to `dist/` and produces hook binaries. Ensures the tree is syntactically valid and bundle graph resolves.

**Failure:** fix compile/bundle errors; ensure new files are added to `scripts/build.mjs` entry points when needed.

## 3. `pnpm paradius-doctor`

Runs install/path parity and other runtime invariants (see `scripts/paradius-doctor.mjs`). Surfaces broken installs or missing artifacts before they reach users.

**Failure:** follow doctor output; often a missing file in `dist/` or hooks registration mismatch.

## Execution context

The coordinator uses `pnpm -C <dev-repo-path> <script>` so validation always targets `$PARADIUS_DEV_REPO`, not the client workspace cwd.

## Policy

If any step fails, the lifecycle **does not** pop the stash or push. Resolve failures locally, then retry or recover the stash manually (`git stash list` in the dev repo).
