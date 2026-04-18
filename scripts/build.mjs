import { mkdirSync } from "node:fs";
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
  "pre-tool-task-deny",
  "before-mcp-dispatch",
  "after-mcp-dispatch",
  "before-shell-agent-deny",
  "before-read-file-secrets",
  "pre-compact-warn",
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

function ensureOutDirs() {
  mkdirSync("dist/hooks", { recursive: true });
  mkdirSync("dist/config/roles", { recursive: true });
  mkdirSync("dist/config/workspace", { recursive: true });
  mkdirSync("dist/lib", { recursive: true });
  mkdirSync("dist/dispatcher", { recursive: true });
  mkdirSync("dist/bin", { recursive: true });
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
        entryPoints: ["src/bin/sync-docs.ts"],
        outfile: "dist/bin/sync-docs.mjs",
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
        entryPoints: ["src/mcp-server/tools/paradius-dispatch.ts"],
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
        ],
        outbase: "src/config",
        outdir: "dist/config",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/lib/logger.ts",
          "src/lib/rule-loader.ts",
          "src/lib/breadcrumb.ts",
          "src/lib/session-state.ts",
          "src/lib/atomic-write.ts",
          "src/lib/docs-sync.ts",
          "src/lib/hook-io.ts",
          "src/lib/intent-classify.ts",
          "src/lib/askq-gate.ts",
        ],
        outbase: "src",
        outdir: "dist",
        outExtension: { ".js": ".mjs" },
      },
      {
        ...base,
        plugins,
        entryPoints: [
          "src/dispatcher/types.ts",
          "src/dispatcher/print-types.ts",
          "src/dispatcher/print-client.ts",
          "src/dispatcher/print-session.ts",
          "src/dispatcher/permissions.ts",
          "src/dispatcher/events.ts",
          "src/dispatcher/prompt.ts",
          "src/dispatcher/session.ts",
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
