#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findCommand } from "./lib/find-command.mjs";
import { resolveInstallDestDir } from "./lib/install-dest.mjs";
import { readInstallState } from "./lib/install-state.mjs";

const pluginRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * @param {unknown} v
 * @param {string[]} acc
 */
function collectHookIds(v, acc) {
  if (typeof v === "string") {
    const m = v.match(/dist\/hooks\/([\w-]+)\.mjs/);
    if (m) acc.push(m[1]);
  } else if (v && typeof v === "object") {
    for (const x of Object.values(v)) {
      collectHookIds(x, acc);
    }
  }
}

/**
 * @param {string} dir
 * @returns {Promise<number | null>}
 */
async function dirBytes(dir) {
  let total = 0;
  async function walk(d) {
    const entries = await readdir(d, { withFileTypes: true });
    for (const e of entries) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        await walk(p);
      } else if (e.isFile()) {
        const st = await stat(p);
        total += st.size;
      }
    }
  }
  try {
    await walk(dir);
    return total;
  } catch {
    return null;
  }
}

/**
 * @param {number | null} b
 * @returns {string}
 */
function fmtKb(b) {
  if (b == null) return "not-applicable";
  return `${Math.round(b / 1024)}KB`;
}

/**
 * @typedef {{ mark: "ok" | "warn" | "err" | "info", label: string, detail: string }} Row
 */

async function runChecks() {
  /** @type {Row[]} */
  const rows = [];

  const nodeVer = process.versions.node;
  const major = Number.parseInt(nodeVer.split(".")[0] ?? "0", 10);
  if (major >= 20) {
    rows.push({ mark: "ok", label: "node", detail: `v${nodeVer}` });
  } else {
    rows.push({ mark: "err", label: "node", detail: `v${nodeVer} (need >= 20)` });
  }

  rows.push({
    mark: "ok",
    label: "platform",
    detail: `${process.platform} / ${process.arch}`,
  });

  const agentPath = findCommand("cursor-agent") ?? findCommand("agent");
  if (agentPath) {
    rows.push({ mark: "ok", label: "cursor-agent", detail: agentPath });
  } else {
    rows.push({
      mark: "warn",
      label: "cursor-agent",
      detail: "not found on PATH (install later if needed)",
    });
  }

  let sourceOk = true;
  for (const name of [".cursor-plugin/plugin.json", "hooks/hooks-cursor.json", "mcp.json"]) {
    try {
      await stat(join(pluginRoot, name));
    } catch {
      sourceOk = false;
    }
  }
  rows.push({
    mark: sourceOk ? "ok" : "err",
    label: "plugin source",
    detail: pluginRoot,
  });

  const hookIds = [];
  try {
    const hj = JSON.parse(await readFile(join(pluginRoot, "hooks/hooks-cursor.json"), "utf8"));
    collectHookIds(hj.hooks, hookIds);
  } catch {
    hookIds.length = 0;
  }
  const uniqueHooks = [...new Set(hookIds)];

  let distOk = true;
  try {
    await stat(join(pluginRoot, "dist", "paradius.mjs"));
    await stat(join(pluginRoot, "dist", "mcp-server.mjs"));
    for (const id of uniqueHooks) {
      await stat(join(pluginRoot, "dist", "hooks", `${id}.mjs`));
    }
  } catch {
    distOk = false;
  }
  rows.push({
    mark: distOk ? "ok" : "err",
    label: "dist built",
    detail: distOk
      ? `dist/paradius.mjs + ${uniqueHooks.length} hooks + mcp-server`
      : "missing dist outputs — run pnpm build",
  });

  const destRoot = resolveInstallDestDir();
  let installDestOk = false;
  try {
    await stat(join(destRoot, "dist", "paradius.mjs"));
    installDestOk = true;
  } catch {
    installDestOk = false;
  }
  rows.push({
    mark: installDestOk ? "ok" : "warn",
    label: "install dest",
    detail: installDestOk ? destRoot : `MISSING — run: pnpm paradius-install (${destRoot})`,
  });

  // Size mismatch during dev is expected (unsync'd changes); report as informational,
  // never warn. `pnpm paradius-install` reconciles.
  const devAssets = join(pluginRoot, "assets");
  const instAssets = join(destRoot, "assets");
  const devB = await dirBytes(devAssets);
  const instB = installDestOk ? await dirBytes(instAssets) : null;
  let parityDetail = `dev=${fmtKb(devB)}, installed=${fmtKb(instB)}`;
  if (devB != null && instB != null && devB !== instB) {
    const delta = devB > instB ? "dev larger" : "installed larger";
    parityDetail = `dev=${fmtKb(devB)}, installed=${fmtKb(instB)} (${delta}; run pnpm sync)`;
  }
  rows.push({ mark: "info", label: "assets parity", detail: parityDetail });

  const manifests = [".cursor-plugin/plugin.json", "hooks/hooks-cursor.json", "mcp.json"];
  let manifestOk = true;
  const roots = [pluginRoot];
  if (installDestOk) roots.push(destRoot);
  for (const root of roots) {
    for (const m of manifests) {
      try {
        JSON.parse(await readFile(join(root, m), "utf8"));
      } catch {
        manifestOk = false;
      }
    }
  }
  rows.push({
    mark: manifestOk ? "ok" : "err",
    label: "manifests parse",
    detail: manifests.join(", "),
  });

  const installDir = process.env.PARADIUS_INSTALL_DIR?.trim() || resolveInstallDestDir();
  const devRepo = process.env.PARADIUS_DEV_REPO?.trim();

  const state = await readInstallState(installDir);
  if (state.kind === "absent") {
    rows.push({ mark: "warn", label: "install-state", detail: "absent (first run?)" });
  } else if (state.kind === "corrupt") {
    rows.push({ mark: "err", label: "install-state", detail: `corrupt: ${state.error}` });
  } else {
    const { installed_sha, installed_at, tool_version } = state.data;
    rows.push({
      mark: "ok",
      label: "install-state",
      detail: `sha=${installed_sha.slice(0, 8)} tool=${tool_version} at=${installed_at}`,
    });
    if (devRepo) {
      const headRes = spawnSync("git", ["-C", devRepo, "rev-parse", "HEAD"], { encoding: "utf8" });
      if (headRes.status === 0) {
        const head = headRes.stdout.trim();
        if (head === installed_sha) {
          rows.push({
            mark: "ok",
            label: "sha-parity",
            detail: "installed_sha matches dev repo HEAD",
          });
        } else {
          rows.push({
            mark: "err",
            label: "sha-parity",
            detail: `installed_sha ${installed_sha.slice(0, 8)} does not match dev repo HEAD ${head.slice(0, 8)}. Run \`pnpm paradius-install\` to resync or \`pnpm paradius-doctor --rollback\` to revert.`,
          });
        }
      }
    }
  }

  return rows;
}

function icon(mark) {
  if (mark === "ok") return "✓";
  if (mark === "warn") return "⚠";
  if (mark === "info") return "·";
  return "✗";
}

async function main() {
  if (process.argv.includes("--rollback")) {
    const { rollback } = await import("./install-rollback.mjs");
    const installDir = process.env.PARADIUS_INSTALL_DIR?.trim() || resolveInstallDestDir();
    const devRepo = process.env.PARADIUS_DEV_REPO?.trim();
    if (!devRepo) {
      process.stderr.write("[rollback] PARADIUS_DEV_REPO not set\n");
      process.exit(1);
    }
    const code = await rollback({ installDir, devRepo });
    process.exit(code);
  }

  const rows = await runChecks();
  console.log("paradius doctor ─────────────────────────────────────");
  for (const r of rows) {
    console.log(` ${icon(r.mark)} ${r.label.padEnd(18)} ${r.detail}`);
  }
  console.log("──────────────────────────────────────────────────────");

  let warns = 0;
  let errs = 0;
  for (const r of rows) {
    if (r.mark === "warn") warns += 1;
    if (r.mark === "err") errs += 1;
  }
  console.log(`${warns} warning(s), ${errs} error(s)`);

  if (errs > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(
    `paradius doctor failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
  );
  process.exitCode = 1;
});
