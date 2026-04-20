#!/usr/bin/env node
import { spawn } from "node:child_process";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BOLD = "\u001b[1m";
const RESET = "\u001b[0m";

const pluginRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

/**
 * @param {string} title
 */
function printHeader(title) {
  process.stdout.write(`${BOLD}${title}${RESET}\n`);
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptions} opts
 * @returns {Promise<void>}
 */
function runInherit(command, args, opts = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      cwd: pluginRoot,
      ...opts,
    });
    child.on("error", rejectPromise);
    child.on("close", (code, signal) => {
      if (code === 0) {
        resolvePromise();
        return;
      }
      const detail = signal ? `signal ${signal}` : `exit code ${code}`;
      rejectPromise(new Error(`${command} ${args.join(" ")} failed (${detail})`));
    });
  });
}

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {string | undefined} */
  let workspace;
  let skipInstall = false;
  let skipWorkspace = false;
  let help = false;

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      help = true;
      continue;
    }
    if (a === "--workspace") {
      workspace = argv[i + 1];
      i += 1;
      continue;
    }
    if (a === "--skip-install") {
      skipInstall = true;
      continue;
    }
    if (a === "--skip-workspace") {
      skipWorkspace = true;
    }
  }

  return { workspace, skipInstall, skipWorkspace, help };
}

async function main() {
  const { workspace: wsFlag, skipInstall, skipWorkspace, help } = parseArgs(process.argv);
  if (help) {
    process.stdout.write(
      "Usage: node scripts/bootstrap.mjs [--workspace <path>] [--skip-install] [--skip-workspace]\n",
    );
    process.exit(0);
  }

  let workspace = wsFlag?.trim();
  if (!workspace) {
    if (basename(pluginRoot) === "paradius-cursor-plugin") {
      workspace = resolve(pluginRoot, "..");
    } else {
      process.stderr.write(
        "[bootstrap] Plugin folder is not named paradius-cursor-plugin or is not nested under a parent workspace. Pass --workspace explicitly.\n",
      );
      process.exit(1);
    }
  }

  const resolvedWorkspace = resolve(workspace);

  if (!skipInstall) {
    printHeader(">>> pnpm install");
    await runInherit("pnpm", ["install"]);
  }

  printHeader(">>> pnpm build");
  await runInherit("pnpm", ["build"]);

  printHeader(">>> pnpm paradius-install");
  await runInherit("pnpm", ["paradius-install"]);

  if (!skipWorkspace) {
    printHeader(">>> node scripts/setup-workspace.mjs");
    await runInherit("node", ["scripts/setup-workspace.mjs", "--workspace", resolvedWorkspace]);
  }

  printHeader(">>> pnpm run doctor");
  await runInherit("pnpm", ["run", "doctor"]);

  process.stdout.write("Paradius instalado. Reabrí Cursor para activar.\n");
}

main().catch((err) => {
  process.stderr.write(
    `[bootstrap] ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(1);
});
