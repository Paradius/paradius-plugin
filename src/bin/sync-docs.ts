import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type SyncDocsResult, syncDocs } from "../lib/docs-sync.js";

const HELP = `paradius-sync-docs — mirror plugin docs and commands into the workspace

Usage:
  sync-docs [--help]

Options:
  -h, --help   Print this help and exit 0.

Environment:
  PARADIUS_CWD   Workspace root (defaults to process.cwd()).

Behavior:
  1. Mirrors paradius-cursor-plugin/assets/docs/paradius/**.md into
     <workspace>/.cursor/docs/paradius/ with a per-file auto-generated header.
  2. Mirrors paradius-cursor-plugin/assets/commands/**.md into
     <workspace>/.cursor/commands/ verbatim (so Cursor slash commands parse
     their YAML frontmatter correctly).
  Both passes share <workspace>/.cursor-session/docs-sync.lock for concurrency.
`;

function wantsHelp(argv: readonly string[]): boolean {
  return argv.includes("--help") || argv.includes("-h");
}

function formatSummary(label: string, result: SyncDocsResult): string {
  return (
    `${label}: +${String(result.added.length)} added, ~${String(result.updated.length)} updated, ` +
    `-${String(result.removed.length)} removed, ${String(result.unchanged)} unchanged, ` +
    `${String(result.skipped.length)} skipped (${String(result.durationMs)}ms)`
  );
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (wantsHelp(argv)) {
    process.stdout.write(HELP);
    return;
  }
  const pluginRoot = fileURLToPath(new URL("../..", import.meta.url));
  const workspace = process.env.PARADIUS_CWD ?? process.cwd();

  const docsResult = await syncDocs({
    sourceDir: join(pluginRoot, "assets/docs/paradius"),
    destDir: join(workspace, ".cursor/docs/paradius"),
    lockFile: join(workspace, ".cursor-session/docs-sync.lock"),
  });
  console.log(formatSummary("docs sync", docsResult));
  if (docsResult.skipped.length > 0) {
    for (const s of docsResult.skipped) {
      console.log(`  skipped ${s.file}: ${s.reason}`);
    }
  }

  // Slash commands are mirrored verbatim (empty header) because Cursor
  // requires YAML frontmatter at byte 0 to register the `description` field
  // and the command body. Injecting our standard HTML comment header would
  // shift the frontmatter and silently break the slash command.
  const commandsResult = await syncDocs({
    sourceDir: join(pluginRoot, "assets/commands"),
    destDir: join(workspace, ".cursor/commands"),
    lockFile: join(workspace, ".cursor-session/docs-sync.lock"),
    header: () => "",
  });
  console.log(formatSummary("commands sync", commandsResult));
  if (commandsResult.skipped.length > 0) {
    for (const s of commandsResult.skipped) {
      console.log(`  skipped ${s.file}: ${s.reason}`);
    }
  }
}

main().catch((err) => {
  console.error(`sync-docs failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
