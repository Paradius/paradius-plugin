#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { copyPlugin, setExecutableBits } from "./lib/copy-plugin.mjs";
import { resolveInstallDestDir } from "./lib/install-dest.mjs";
import { readInstallState, writeInstallState } from "./lib/install-state.mjs";
import { rewriteMcpAbsolutePaths, writeMcpDevRepoEnv } from "./lib/rewrite-mcp-paths.mjs";

async function recordInstallState({ destDir, sourceRepoPath, previous_sha }) {
  const shaResult = spawnSync("git", ["-C", sourceRepoPath, "rev-parse", "HEAD"], {
    encoding: "utf8",
  });
  if (shaResult.status !== 0) {
    process.stderr.write(
      `[paradius-install] cannot resolve HEAD of ${sourceRepoPath}: ${shaResult.stderr ?? ""}\n`,
    );
    return;
  }
  const installed_sha = shaResult.stdout.trim();
  if (!/^[a-f0-9]{40}$/.test(installed_sha)) {
    process.stderr.write(`[paradius-install] unexpected rev-parse output: ${installed_sha}\n`);
    return;
  }
  const pkg = JSON.parse(readFileSync(resolve(sourceRepoPath, "package.json"), "utf8"));
  await writeInstallState(destDir, {
    installed_sha,
    previous_sha,
    source_path: sourceRepoPath,
    tool_version: typeof pkg.version === "string" ? pkg.version : "0.0.0",
  });
  process.stdout.write(`[paradius-install] state written: sha=${installed_sha.slice(0, 8)}\n`);
}

async function main() {
  const sourceDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const destDir = resolveInstallDestDir();

  const prior = await readInstallState(destDir);
  const previous_sha =
    prior.kind === "present" &&
    prior.data &&
    typeof prior.data.installed_sha === "string" &&
    /^[a-f0-9]{40}$/.test(prior.data.installed_sha)
      ? prior.data.installed_sha
      : null;

  console.log(`paradius install: ${sourceDir} → ${destDir}`);
  const result = await copyPlugin({ sourceDir, destDir });
  await setExecutableBits(destDir);
  console.log(
    `paradius install: ${result.copied} copied, ${result.removed} removed (${result.durationMs}ms)`,
  );
  // Cursor launches MCP servers with cwd = user home, so any `dist/…mjs` style
  // relative path in the shipped mcp.json fails with MODULE_NOT_FOUND. Rewrite
  // those to absolute paths rooted at the install destination.
  const mcpRewrite = await rewriteMcpAbsolutePaths(destDir);
  if (mcpRewrite.present) {
    console.log(
      `paradius install: mcp.json ${mcpRewrite.rewritten > 0 ? `rewritten (${mcpRewrite.rewritten} path${mcpRewrite.rewritten === 1 ? "" : "s"})` : "absolute paths already"}`,
    );
  }
  // Pin PARADIUS_DEV_REPO to this checkout so the MCP server (and plugin-updater)
  // always know where the dev repo lives — Cursor doesn't propagate workspace env vars.
  const envWrite = await writeMcpDevRepoEnv(destDir, sourceDir);
  if (envWrite.present) {
    console.log(
      `paradius install: mcp.json PARADIUS_DEV_REPO ${envWrite.updated > 0 ? `pinned (${envWrite.updated} server${envWrite.updated === 1 ? "" : "s"})` : "already pinned"} \u2192 ${sourceDir}`,
    );
  }
  await recordInstallState({ destDir, sourceRepoPath: sourceDir, previous_sha });
}

main().catch((err) => {
  console.error(
    `paradius install failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
  );
  process.exitCode = 1;
});
