import { copyFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { chmod } from "node:fs/promises";
import { readdir } from "node:fs/promises";
import path, { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const base = {
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  sourcemap: true,
};

const hooks = [
  "session-start",
  "install-status-render",
  "before-tool-task-deny",
  "before-mcp-dispatch",
  "before-mcp-bypass-confirm-tier",
  "after-mcp-dispatch",
  "before-shell-mutator-deny",
  "before-shell-agent-deny",
  "before-read-file-secrets",
  "before-compact-warn",
  "hook-schemas",
];

/**
 * @param {string} dir
 * @returns {Promise<void>}
 */
async function chmodDistMjs(dir) {
  if (process.platform === "win32") return;
  async function walk(d) {
    const entries = await readdir(d, { withFileTypes: true });
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        await walk(p);
      } else if (e.isFile() && e.name.endsWith(".mjs")) {
        await chmod(p, 0o755);
      }
    }
  }
  try {
    await walk(dir);
  } catch {
    // dist may be missing in partial runs
  }
}

/**
 * @param {{ onRebuild?: (result: import('esbuild').BuildResult) => void }} [opts]
 * @returns {import('esbuild').Plugin}
 */
function rebuildNotifyPlugin(opts = {}) {
  return {
    name: "paradius-rebuild-notify",
    setup(build) {
      build.onEnd(async (result) => {
        if (result.errors.length === 0) {
          await chmodDistMjs("dist");
          opts.onRebuild?.(result);
        }
      });
    },
  };
}

function cleanStaleHookArtifacts() {
  const hookDir = join(process.cwd(), "dist/hooks");
  const keep = new Set();
  for (const h of hooks) {
    keep.add(`${h}.mjs`);
    keep.add(`${h}.mjs.map`);
  }
  try {
    for (const f of readdirSync(hookDir)) {
      if (!keep.has(f)) {
        unlinkSync(join(hookDir, f));
      }
    }
  } catch {
    /* dist/hooks may be missing in partial runs */
  }
}

function ensureOutDirs() {
  mkdirSync("dist/hooks", { recursive: true });
  mkdirSync("dist/config/roles", { recursive: true });
  mkdirSync("dist/config/workspace", { recursive: true });
  mkdirSync("dist/lib", { recursive: true });
  mkdirSync("dist/roles/plugin-updater", { recursive: true });
  mkdirSync("dist/dispatcher", { recursive: true });
  mkdirSync("dist/bin", { recursive: true });
  mkdirSync("dist/cli", { recursive: true });
  mkdirSync("dist/dashboard", { recursive: true });
}

/**
 * @param {{ watch?: boolean, onRebuild?: (result: import('esbuild').BuildResult) => void }} [options]
 */
export async function buildAll(options = {}) {
  const { watch = false, onRebuild } = options;
  const plugins = watch ? [rebuildNotifyPlugin({ onRebuild })] : [];

  ensureOutDirs();

  /** @returns {import('esbuild').BuildOptions[]} */
  function allBuildOptions() {
    return [
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/cli/paradius.ts"],
        outfile: "dist/paradius.mjs",
      },
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/cli/metrics-cmd.ts"],
        outfile: "dist/cli/metrics-cmd.mjs",
      },
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/cli/analytics-cmd.ts"],
        outfile: "dist/cli/analytics-cmd.mjs",
      },
      {
        ...base,
        plugins,
        entryPoints: ["src/dashboard/empty-state.ts"],
        outfile: "dist/dashboard/empty-state.mjs",
        format: "esm",
        platform: "browser",
        target: "es2020",
      },
      {
        ...base,
        plugins,
        entryPoints: ["src/dashboard/server.ts"],
        outfile: "dist/dashboard/server.mjs",
      },
      {
        ...base,
        plugins,
        entryPoints: ["src/dashboard/auth.ts"],
        outfile: "dist/dashboard/auth.mjs",
      },
      {
        ...base,
        plugins,
        entryPoints: ["src/dashboard/query-window.ts"],
        outfile: "dist/dashboard/query-window.mjs",
      },
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/bin/sync-docs.ts"],
        outfile: "dist/bin/sync-docs.mjs",
      },
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/bin/attach.ts"],
        outfile: "dist/bin/attach.mjs",
      },
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/bin/whoami.ts"],
        outfile: "dist/bin/whoami.mjs",
      },
      {
        ...base,
        plugins,
        entryPoints: ["src/mcp-server/server.ts"],
        outfile: "dist/mcp-server.mjs",
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/mcp-server/tools/paradius-dispatch.ts",
          "src/mcp-server/tools/paradius-recover.ts",
          "src/mcp-server/tools/paradius-session-complete.ts",
          "src/mcp-server/tools/paradius-dashboard.ts",
          "src/mcp-server/tools/paradius-bypass.ts",
          "src/mcp-server/tools/paradius-bypass-confirm.ts",
        ],
        outbase: "src/mcp-server",
        outdir: "dist/mcp-server",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: hooks.map((h) => `src/hooks/${h}.ts`),
        outdir: "dist/hooks",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/config/budget.ts",
          "src/config/roles/index.ts",
          "src/config/roles/schema.ts",
          "src/config/roles/data.ts",
          "src/config/roles/resolver.ts",
        ],
        outbase: "src/config",
        outdir: "dist/config",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/config/workspace/models.ts",
          "src/config/workspace/capabilities.ts",
          "src/config/workspace/profiles.ts",
          "src/config/workspace/rule-tokens.ts",
          "src/config/workspace/submodules.ts",
        ],
        outbase: "src/config",
        outdir: "dist/config",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: ["src/config/overlay/schema.ts", "src/config/overlay/loader.ts"],
        outbase: "src/config",
        outdir: "dist/config",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/lib/which.ts",
          "src/lib/logger.ts",
          "src/lib/rule-loader.ts",
          "src/lib/breadcrumb.ts",
          "src/lib/extract-breadcrumb-sections.ts",
          "src/lib/session-state.ts",
          "src/lib/bypass-state.ts",
          "src/lib/audit-state.ts",
          "src/lib/bypass-nonce.ts",
          "src/lib/debug-flag.ts",
          "src/lib/director-injection.ts",
          "src/lib/dispatch-args.ts",
          "src/lib/plugin-root.ts",
          "src/lib/active-session-registry.ts",
          "src/lib/ide-identity.ts",
          "src/lib/hook-cwd.ts",
          "src/lib/session-scaffold.ts",
          "src/lib/workspace-resolve.ts",
          "src/lib/atomic-write.ts",
          "src/lib/file-lock.ts",
          "src/lib/file-lock-payload.ts",
          "src/lib/fsync-helper.ts",
          "src/lib/ndjson-truncate.ts",
          "src/lib/disk-sweep.ts",
          "src/lib/command-classifier.ts",
          "src/lib/catastrophic-non-git.ts",
          "src/lib/git-path-extract.ts",
          "src/lib/secrets-match.ts",
          "src/lib/shell-mutator-policy.ts",
          "src/lib/docs-sync.ts",
          "src/lib/hook-envelope.ts",
          "src/lib/hook-io.ts",
          "src/lib/intent-classify.ts",
          "src/lib/askq-gate.ts",
          "src/lib/token-estimate.ts",
          "src/lib/nested-opus-guard.ts",
          "src/lib/plugin-repo.ts",
          "src/lib/install-state.ts",
          "src/lib/attachment-store.ts",
          "src/lib/session-reconstruction.ts",
          "src/lib/session-complete.ts",
          "src/lib/session-id.ts",
          "src/lib/session-marker.ts",
          "src/lib/gate-evidence.ts",
          "src/lib/dispatch-terminal.ts",
          "src/lib/session-start-render.ts",
          "src/lib/metrics-queries.ts",
          "src/lib/cost-calc.ts",
          "src/lib/cost-config.ts",
          "src/lib/pre-completion-config.ts",
          "src/roles/plugin-updater/index.ts",
          "src/roles/plugin-updater/dispatch-wiring.ts",
        ],
        outbase: "src",
        outdir: "dist",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        banner: { js: "#!/usr/bin/env node\n" },
        entryPoints: ["src/dispatcher/run.ts"],
        outfile: "dist/dispatcher/run.mjs",
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/dispatcher/types.ts",
          "src/dispatcher/dispatch-output.ts",
          "src/dispatcher/classify-stderr.ts",
          "src/dispatcher/enrich-failure.ts",
          "src/dispatcher/print-types.ts",
          "src/dispatcher/spawn.ts",
          "src/dispatcher/resolve-binary.ts",
          "src/dispatcher/print-client.ts",
          "src/dispatcher/record.ts",
          "src/dispatcher/replay.ts",
          "src/dispatcher/print-session.ts",
          "src/dispatcher/extract-plan.ts",
          "src/dispatcher/permissions.ts",
          "src/dispatcher/events.ts",
          "src/dispatcher/prompt.ts",
          "src/dispatcher/agent-body.ts",
          "src/dispatcher/session.ts",
          "src/dispatcher/dispatch-heartbeat.ts",
        ],
        outbase: "src",
        outdir: "dist",
        outExtension: { ".js": ".mjs" },
      },
    ];
  }

  if (!watch) {
    for (const opts of allBuildOptions()) {
      await esbuild.build(opts);
    }
    cleanStaleHookArtifacts();
    copyFileSync(
      join(process.cwd(), "src/dashboard/index.html"),
      join(process.cwd(), "dist/dashboard/index.html"),
    );
    await chmodDistMjs("dist");
    return;
  }

  const contexts = await Promise.all(allBuildOptions().map((opts) => esbuild.context(opts)));
  await Promise.all(contexts.map((ctx) => ctx.watch()));
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  await buildAll({ watch: false });
}
