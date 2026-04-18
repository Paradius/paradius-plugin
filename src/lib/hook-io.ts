import type { Readable } from "node:stream";

export async function readStdinJson<T = Record<string, unknown>>(
  stream: Readable = process.stdin,
): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

export function emit(obj: unknown): void {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

export function emitError(where: string, err: unknown, failClosed: boolean): never {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`[paradius-hook:${where}] ${msg}\n`);
  if (failClosed) {
    process.stdout.write(
      `${JSON.stringify({
        permission: "deny",
        user_message: `Paradius hook '${where}' failed closed: ${msg}`,
      })}\n`,
    );
  } else {
    process.stdout.write("{}\n");
  }
  process.exit(failClosed ? 1 : 0);
}
