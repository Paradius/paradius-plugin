import { formatSessionMarkdown, reconstruct } from "../lib/session-reconstruction.js";

export async function recoverCli(argv: string[]): Promise<void> {
  const sessionId = argv[0];
  if (!sessionId) {
    process.stderr.write("Usage: paradius recover <sessionId>\n");
    process.exitCode = 1;
    return;
  }
  try {
    const summary = await reconstruct(sessionId);
    process.stdout.write(formatSessionMarkdown(summary));
  } catch (err) {
    process.stderr.write(`paradius recover: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  }
}
