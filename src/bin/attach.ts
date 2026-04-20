import { readFile } from "node:fs/promises";
import { detectImageExtension, saveAttachment } from "../lib/attachment-store.js";

function parseArgs(argv: string[]): { desc?: string; src?: string } {
  const out: { desc?: string; src?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a === "--desc" && argv[i + 1]) {
      out.desc = argv[i + 1];
      i += 1;
    } else if (a === "--src" && argv[i + 1]) {
      out.src = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

async function readStdinBuffer(): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const desc = args.desc;
  if (!desc) {
    process.stderr.write("paradius-attach: --desc is required\n");
    process.exitCode = 1;
    return;
  }

  let buffer: Buffer;
  if (args.src) {
    buffer = await readFile(args.src);
  } else {
    buffer = await readStdinBuffer();
  }

  if (buffer.length === 0) {
    process.stderr.write("paradius-attach: no input (use --src <file> or pipe an image)\n");
    process.exitCode = 1;
    return;
  }

  const ext = detectImageExtension(buffer);
  const sessionId = process.env.PARADIUS_SESSION_ID ?? "unknown";
  try {
    const saved = await saveAttachment({
      sessionId,
      desc,
      buffer,
      ext,
    });
    process.stdout.write(`${saved.absolutePath}\n`);
  } catch (err) {
    process.stderr.write(`paradius-attach: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  }
}

void main();
