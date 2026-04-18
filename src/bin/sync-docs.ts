import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { syncDocs } from "../lib/docs-sync.js";

async function main(): Promise<void> {
  const pluginRoot = fileURLToPath(new URL("../..", import.meta.url));
  const workspace = process.env.PARADIUS_CWD ?? process.cwd();
  const result = await syncDocs({
    sourceDir: join(pluginRoot, "assets/docs/paradius"),
    destDir: join(workspace, ".cursor/docs/paradius"),
    lockFile: join(workspace, ".cursor-session/docs-sync.lock"),
  });
  const summary =
    `docs sync: +${String(result.added.length)} added, ~${String(result.updated.length)} updated, ` +
    `-${String(result.removed.length)} removed, ${String(result.unchanged)} unchanged, ` +
    `${String(result.skipped.length)} skipped (${String(result.durationMs)}ms)`;
  console.log(summary);
  if (result.skipped.length > 0) {
    for (const s of result.skipped) {
      console.log(`  skipped ${s.file}: ${s.reason}`);
    }
  }
}

main().catch((err) => {
  console.error(`sync-docs failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
