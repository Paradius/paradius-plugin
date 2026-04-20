import {
  type DispatchNode,
  type SessionSummary,
  buildDispatchTree,
  buildSessionSummary,
  hookDenyStats,
  latestSessionId,
  topRoles,
  truncationByTier,
} from "../lib/metrics-queries.js";

function fmtDur(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h > 0) return `${h}h ${m}m`;
  const s = Math.floor((ms % 60_000) / 1000);
  return `${m}m ${s}s`;
}

function printSession(s: SessionSummary): void {
  const start = s.started ? new Date(s.started) : null;
  const last = s.lastTs ? new Date(s.lastTs) : null;
  const durMs =
    start && last && !Number.isNaN(start.getTime()) && !Number.isNaN(last.getTime())
      ? last.getTime() - start.getTime()
      : 0;
  const lines = [
    `Session ${s.sessionId} (profile: ${s.profile ?? "unknown"})`,
    `Started:    ${start ? `${start.toISOString().replace("T", " ").slice(0, 19)} UTC` : "?"}`,
    `Duration:   ${durMs > 0 ? fmtDur(durMs) : "?"}`,
    `Dispatches: ${s.dispatchStarts} (${s.dispatchCoord} coord, ${s.dispatchExec} exec)`,
    `Tokens:     ${s.tokensIn.toLocaleString()} in / ${s.tokensOut.toLocaleString()} out`,
  ];
  if (s.budgetUsedPct !== undefined || s.tokensUsedPct !== undefined) {
    const parts = [];
    if (s.budgetUsedPct !== undefined) parts.push(`${s.budgetUsedPct}% dispatches`);
    if (s.tokensUsedPct !== undefined) parts.push(`${s.tokensUsedPct}% tokens`);
    lines.push(`Budget:     ${parts.join(" / ")} used`);
  }
  lines.push("", "Top roles:");
  const roles = [...s.roleCounts.entries()].sort((a, b) => b[1].ok - a[1].ok);
  for (const [role, v] of roles) {
    lines.push(`  ${role.padEnd(16)} ${v.ok}  ok`);
  }
  lines.push("", "Decisions:");
  lines.push(`  truncs (tier=coord)  ${s.truncCoord}`);
  lines.push(`  truncs (tier=exec)   ${s.truncExec}`);
  lines.push(`  deny (shell)         ${s.shellDenies.length}`);
  if (s.shellDenies.length > 0) {
    lines.push(`    [${s.shellDenies[0].cmd.slice(0, 80)}…]`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function printTree(node: DispatchNode, depth: number): void {
  const pad = "  ".repeat(depth);
  const label = `${node.dispatchId.slice(0, 8)}… ${node.tier} ${node.role}`.padEnd(40);
  const sec = (node.durationMs / 1000).toFixed(1);
  process.stdout.write(`${pad}${label}  ${sec}s  ${node.tokensOut}/tokens-out  ${node.status}\n`);
  for (const c of node.children) printTree(c, depth + 1);
}

export async function metricsMain(argv: string[]): Promise<void> {
  const cwd = process.env.PARADIUS_CWD ?? process.cwd();
  const sub = argv[0];
  if (!sub || sub === "--help" || sub === "-h") {
    process.stderr.write(
      "usage: paradius metrics session [sessionId] | roles --last N | hooks --last N | tree <dispatchId> | truncations --last N\n",
    );
    process.exitCode = 1;
    return;
  }
  if (sub === "session") {
    const sid = argv[1] ?? process.env.PARADIUS_SESSION_ID ?? (await latestSessionId(cwd));
    if (!sid) {
      process.stderr.write("paradius metrics session: no session id in logs or env\n");
      process.exitCode = 1;
      return;
    }
    const sum = await buildSessionSummary(cwd, sid);
    if (!sum) {
      process.stderr.write(`paradius metrics session: no data for ${sid}\n`);
      process.exitCode = 1;
      return;
    }
    printSession(sum);
    return;
  }
  if (sub === "roles") {
    const lastIdx = argv.indexOf("--last");
    const n =
      lastIdx >= 0 && argv[lastIdx + 1]
        ? Math.max(1, Number.parseInt(argv[lastIdx + 1], 10) || 30)
        : 30;
    const rows = await topRoles(cwd, n);
    process.stdout.write(`Top roles (last ${n} sessions)\n\n`);
    for (const r of rows) {
      process.stdout.write(`  ${r.role.padEnd(20)} ${r.count} starts, ${r.ok} ok\n`);
    }
    return;
  }
  if (sub === "hooks") {
    const lastIdx = argv.indexOf("--last");
    const n =
      lastIdx >= 0 && argv[lastIdx + 1]
        ? Math.max(1, Number.parseInt(argv[lastIdx + 1], 10) || 30)
        : 30;
    const rows = await hookDenyStats(cwd, n);
    process.stdout.write(`Hook deny/warn (last ${n} sessions)\n\n`);
    for (const r of rows) {
      process.stdout.write(`  ${r.hook.padEnd(28)} deny=${r.deny} warn=${r.warn}\n`);
    }
    return;
  }
  if (sub === "tree") {
    const root = argv[1];
    if (!root) {
      process.stderr.write("usage: paradius metrics tree <rootDispatchId>\n");
      process.exitCode = 1;
      return;
    }
    const tree = await buildDispatchTree(cwd, root);
    if (!tree) {
      process.stderr.write(`paradius metrics tree: no dispatch ${root}\n`);
      process.exitCode = 1;
      return;
    }
    printTree(tree, 0);
    return;
  }
  if (sub === "truncations") {
    const lastIdx = argv.indexOf("--last");
    const n =
      lastIdx >= 0 && argv[lastIdx + 1]
        ? Math.max(1, Number.parseInt(argv[lastIdx + 1], 10) || 30)
        : 30;
    const rows = await truncationByTier(cwd, n);
    process.stdout.write(`Truncations by tier (last ${n} sessions)\n\n`);
    for (const r of rows) {
      process.stdout.write(`  ${r.tier.padEnd(16)} ${r.count}\n`);
    }
    return;
  }
  process.stderr.write(`paradius metrics: unknown subcommand ${sub}\n`);
  process.exitCode = 1;
}
