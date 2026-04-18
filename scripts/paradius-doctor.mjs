#!/usr/bin/env node
import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findCommand } from "./lib/find-command.mjs";
import { resolveInstallDestDir } from "./lib/install-dest.mjs";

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
  for (const name of ["plugin.json", "hooks.json", "mcp.json"]) {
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
    const hj = JSON.parse(await readFile(join(pluginRoot, "hooks.json"), "utf8"));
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

  const manifests = ["plugin.json", "hooks.json", "mcp.json"];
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

  return rows;
}

function icon(mark) {
  if (mark === "ok") return "✓";
  if (mark === "warn") return "⚠";
  if (mark === "info") return "·";
  return "✗";
}

async function main() {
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
