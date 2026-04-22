#!/usr/bin/env node
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { probe as probe18 } from "./diagnose/active-session-registry.mjs";
import { probe as probe10 } from "./diagnose/before-tool-task-deny-log.mjs";
import { probe as probe05 } from "./diagnose/bypass-path.mjs";
import { probe as probe06 } from "./diagnose/bypass-session-id.mjs";
import { probe as probe20 } from "./diagnose/cli-failure-enrichment.mjs";
import { probe as probe17 } from "./diagnose/compact-warn-workspace-cwd.mjs";
import { probe as probe19 } from "./diagnose/config-overlay-precedence.mjs";
import { probe as probe01 } from "./diagnose/director-inject.mjs";
import { probe as probe03 } from "./diagnose/dispatch-args-shape.mjs";
import { probe as probe04 } from "./diagnose/dispatch-deny-logging.mjs";
import { probe as probe16 } from "./diagnose/dispatch-error-surface.mjs";
import { probe as probe15 } from "./diagnose/dispatch-wrapped-tool-input.mjs";
import { probe as probe08 } from "./diagnose/install-leftovers.mjs";
import { probe as probe09 } from "./diagnose/install-state.mjs";
import { probe as probe12 } from "./diagnose/install-status-without-git.mjs";
import { probe as probe11 } from "./diagnose/mcp-hook-cwd-resolution.mjs";
import { probe as probe14 } from "./diagnose/plugin-root-discovery.mjs";
import { probe as probe02 } from "./diagnose/scaffold-layout.mjs";
import { probe as probe07 } from "./diagnose/session-start-emit-fields.mjs";
import { probe as probe21 } from "./diagnose/whoami-cli-ide-drift.mjs";
import { resolveInstallDestDir } from "./lib/install-dest.mjs";

const PLUGIN_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Execution order; each probe's `id` must match its stable slug here. */
const PROBE_IDS = [
  "director-inject",
  "scaffold-layout",
  "dispatch-args-shape",
  "dispatch-deny-logging",
  "bypass-path",
  "bypass-session-id",
  "session-start-emit-fields",
  "install-leftovers",
  "install-state",
  "before-tool-task-deny-log",
  "mcp-hook-cwd-resolution",
  "install-status-without-git",
  "plugin-root-discovery",
  "dispatch-wrapped-tool-input",
  "dispatch-error-surface",
  "compact-warn-workspace-cwd",
  "active-session-registry",
  "config-overlay-precedence",
  "cli-failure-enrichment",
  "whoami-cli-ide-drift",
];

const PROBES = [
  probe01,
  probe02,
  probe03,
  probe04,
  probe05,
  probe06,
  probe07,
  probe08,
  probe09,
  probe10,
  probe11,
  probe12,
  probe14,
  probe15,
  probe16,
  probe17,
  probe18,
  probe19,
  probe20,
  probe21,
];

/** Legacy `bug-NN` ids (pre-renames); maps to current probe id. No `bug-13` (unused). */
const LEGACY_BUG_TO_ID = Object.freeze({
  "bug-01": "director-inject",
  "bug-02": "scaffold-layout",
  "bug-03": "dispatch-args-shape",
  "bug-04": "dispatch-deny-logging",
  "bug-05": "bypass-path",
  "bug-06": "bypass-session-id",
  "bug-07": "session-start-emit-fields",
  "bug-08": "install-leftovers",
  "bug-09": "install-state",
  "bug-10": "before-tool-task-deny-log",
  "bug-11": "mcp-hook-cwd-resolution",
  "bug-12": "install-status-without-git",
  "bug-14": "plugin-root-discovery",
  "bug-15": "dispatch-wrapped-tool-input",
  "bug-16": "dispatch-error-surface",
  "bug-17": "compact-warn-workspace-cwd",
  "bug-18": "active-session-registry",
  "bug-19": "config-overlay-precedence",
  "bug-20": "cli-failure-enrichment",
  "bug-21": "whoami-cli-ide-drift",
});

function parseArgv(argv) {
  const out = { json: false, report: null, probe: null, workspace: null };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") out.json = true;
    else if (arg === "--report") out.report = argv[++i] ?? "";
    else if (arg === "--probe" || arg === "--only") out.probe = argv[++i] ?? "";
    else if (arg === "--bug") out.probe = argv[++i] ?? "";
    else if (arg === "--workspace") out.workspace = argv[++i] ?? "";
    else if (arg === "--help" || arg === "-h") out.help = true;
  }
  return out;
}

function usage() {
  return [
    "paradius-diagnose — integration health checks for the Paradius Cursor plugin",
    "",
    "Usage:",
    "  pnpm paradius-diagnose [options]",
    "",
    "Options:",
    "  --json              Emit a single JSON object to stdout (for automation).",
    "  --report <path>     Write a markdown report to <path>. Defaults to",
    "                      <workspace>/.cursor-session/logs/diagnose-<timestamp>.md.",
    "  --probe <slug>      Run only one probe. Match full id, unique prefix, or legacy bug-NN.",
    "  --only <slug>       Alias for --probe.",
    "  --workspace <dir>   Workspace root used for the report dump. Defaults to process.cwd().",
    "",
  ].join("\n");
}

/**
 * @param {string | null | undefined} raw
 * @returns {string | null} resolved probe id, or null to run all
 */
function resolveProbeFilter(raw) {
  if (!raw) return null;
  const t = raw.trim().toLowerCase();
  if (LEGACY_BUG_TO_ID[t]) return LEGACY_BUG_TO_ID[t];

  const exact = PROBE_IDS.find((id) => id === t);
  if (exact) return exact;

  const prefixed = PROBE_IDS.filter((id) => id.startsWith(t));
  if (prefixed.length === 1) return prefixed[0];

  const m = /^0*(\d{1,2})$/.exec(t);
  if (m) {
    const n = Number(m[1]);
    const legacyKey = `bug-${String(n).padStart(2, "0")}`;
    if (LEGACY_BUG_TO_ID[legacyKey]) return LEGACY_BUG_TO_ID[legacyKey];
  }
  return null;
}

function icon(status) {
  if (status === "pass") return "✓";
  if (status === "fail") return "✗";
  if (status === "skipped") return "·";
  return "?";
}

function pad(s, width) {
  if (s.length >= width) return s;
  return s + " ".repeat(width - s.length);
}

function renderRows(results) {
  const lines = [];
  lines.push("paradius diagnose ────────────────────────────────────");
  for (const r of results) {
    lines.push(` ${icon(r.status)} ${pad(r.id, 32)} ${pad(r.severity, 3)} ${r.title}`);
    lines.push(`     ${r.summary}`);
    if (r.nextStep) lines.push(`     → ${r.nextStep}`);
  }
  lines.push("──────────────────────────────────────────────────────");
  const counts = tally(results);
  lines.push(
    `pass=${counts.pass}  fail=${counts.fail}  unknown=${counts.unknown}  skipped=${counts.skipped}`,
  );
  return lines.join("\n");
}

function renderMarkdown(results, meta) {
  const lines = [];
  lines.push("# Paradius diagnose report");
  lines.push("");
  lines.push(`- generated_at: ${meta.generatedAt}`);
  lines.push(`- plugin_root: \`${meta.pluginRoot}\``);
  lines.push(`- install_dir: \`${meta.installDir}\``);
  if (meta.filter) lines.push(`- filter: \`${meta.filter}\``);
  lines.push("");
  const counts = tally(results);
  lines.push(
    `**pass=${counts.pass} · fail=${counts.fail} · unknown=${counts.unknown} · skipped=${counts.skipped}**`,
  );
  lines.push("");
  lines.push("| Probe | Sev | Status | Title | Summary |");
  lines.push("|---|---|---|---|---|");
  for (const r of results) {
    lines.push(
      `| ${r.id} | ${r.severity} | ${r.status} | ${r.title} | ${r.summary.replace(/\|/g, "\\|")} |`,
    );
  }
  lines.push("");
  for (const r of results) {
    lines.push(`## ${r.id} — ${r.title}`);
    lines.push(`- severity: **${r.severity}**`);
    lines.push(`- status: **${r.status}**`);
    lines.push(`- summary: ${r.summary}`);
    if (r.nextStep) lines.push(`- next step: ${r.nextStep}`);
    lines.push("");
    lines.push("```json");
    lines.push(JSON.stringify(r.evidence, null, 2));
    lines.push("```");
    lines.push("");
  }
  return lines.join("\n");
}

function tally(results) {
  const counts = { pass: 0, fail: 0, unknown: 0, skipped: 0 };
  for (const r of results) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return counts;
}

async function makeContext(opts) {
  const sandboxRoot = await mkdtemp(join(tmpdir(), "paradius-diagnose-"));
  let childIdx = 0;
  async function sandboxChild(name) {
    childIdx += 1;
    const dir = join(sandboxRoot, `${String(childIdx).padStart(2, "0")}-${name}`);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  const installDir = opts.installDir ?? resolveInstallDestDir();
  const distDir = join(PLUGIN_ROOT, "dist");

  return {
    ctx: {
      pluginRoot: PLUGIN_ROOT,
      distDir,
      installDir,
      sandboxRoot,
      sandboxChild,
    },
    cleanup: async () => {
      await rm(sandboxRoot, { recursive: true, force: true });
    },
  };
}

async function main() {
  const opts = parseArgv(process.argv);
  if (opts.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const installDir = process.env.PARADIUS_INSTALL_DIR?.trim() || resolveInstallDestDir();
  const { ctx, cleanup } = await makeContext({ installDir });

  const filter = resolveProbeFilter(opts.probe);
  if (opts.probe?.trim() && filter === null) {
    process.stderr.write(
      `[paradius-diagnose] unknown probe ${JSON.stringify(opts.probe.trim())}. Use --probe <slug>, a unique prefix, legacy bug-01…bug-21, or 01…21.\n`,
    );
    process.exitCode = 2;
    return;
  }
  const workspace = opts.workspace ? resolve(opts.workspace) : process.cwd();

  const results = [];
  try {
    for (const probe of PROBES) {
      const r = await probe(ctx);
      if (filter && r.id !== filter) continue;
      results.push(r);
    }
  } finally {
    await cleanup();
  }

  const generatedAt = new Date().toISOString();
  const meta = { generatedAt, pluginRoot: PLUGIN_ROOT, installDir, filter: filter ?? "(all)" };
  const markdown = renderMarkdown(results, meta);

  const reportPath =
    opts.report ??
    join(workspace, ".cursor-session", "logs", `diagnose-${generatedAt.replace(/[:.]/g, "-")}.md`);
  try {
    await mkdir(join(reportPath, ".."), { recursive: true });
    await writeFile(reportPath, markdown, "utf8");
  } catch (err) {
    process.stderr.write(
      `[paradius-diagnose] warn: could not write report to ${reportPath}: ${err instanceof Error ? err.message : String(err)}\n`,
    );
  }

  if (opts.json) {
    const payload = {
      generated_at: generatedAt,
      plugin_root: PLUGIN_ROOT,
      install_dir: installDir,
      report_path: reportPath,
      tally: tally(results),
      results,
    };
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderRows(results)}\n`);
    process.stdout.write(`report: ${reportPath}\n`);
  }

  const failCount = tally(results).fail;
  if (failCount > 0) process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(
    `paradius-diagnose failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exitCode = 1;
});
