import { ROLES } from "../config/roles/index.js";
import { CLI_MODEL_IDS, resolveModelId, resolveRoleModelId } from "../config/workspace/models.js";

/**
 * `paradius models` — prints the effective model for every role, so humans can
 * sanity-check what will actually be spawned. Honors the workspace overlay
 * when invoked from within a workspace (same resolution path as dispatch).
 */
export async function modelsMain(argv: string[]): Promise<number> {
  const wantsJson = argv.includes("--json");
  const workspaceCwd = process.env.PARADIUS_CWD || process.cwd();

  const aliasRows = Object.keys(CLI_MODEL_IDS).map((alias) => ({
    alias,
    builtin: CLI_MODEL_IDS[alias as keyof typeof CLI_MODEL_IDS],
    effective: resolveModelId(alias as keyof typeof CLI_MODEL_IDS, workspaceCwd),
  }));

  const roleRows = Object.entries(ROLES)
    .map(([name, cfg]) => ({
      role: name,
      tier: cfg.tier,
      alias: cfg.model,
      effective: resolveRoleModelId(name, cfg.model, { workspaceCwd }),
    }))
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier === "coordinator" ? -1 : 1;
      return a.role.localeCompare(b.role);
    });

  if (wantsJson) {
    process.stdout.write(
      `${JSON.stringify({ workspace: workspaceCwd, aliases: aliasRows, roles: roleRows }, null, 2)}\n`,
    );
    return 0;
  }

  const lines: string[] = [];
  lines.push(`# Paradius model resolution (workspace: ${workspaceCwd})`);
  lines.push("");
  lines.push("## Aliases");
  lines.push("| alias | builtin slug | effective slug (after overlay) |");
  lines.push("|---|---|---|");
  for (const r of aliasRows) {
    const drift = r.builtin !== r.effective ? " ← overlay" : "";
    lines.push(`| ${r.alias} | ${r.builtin} | ${r.effective}${drift} |`);
  }
  lines.push("");
  lines.push("## Roles");
  lines.push("| tier | role | alias | effective model |");
  lines.push("|---|---|---|---|");
  for (const r of roleRows) {
    lines.push(`| ${r.tier} | ${r.role} | ${r.alias} | ${r.effective} |`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}
