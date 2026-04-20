import type { Readable } from "node:stream";
import type { z } from "zod";
import { type HookEnvelope, HookEnvelopeSchema } from "./hook-envelope.js";

export async function readStdinJson<T = HookEnvelope>(
  stream: Readable = process.stdin,
  opts?: { schema?: z.ZodType<T> },
): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {} as T;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(`HOOK_ENVELOPE_INVALID: ${e instanceof Error ? e.message : String(e)}`);
  }
  const schema = opts?.schema;
  try {
    if (schema) {
      return schema.parse(parsed) as T;
    }
    return HookEnvelopeSchema.parse(parsed) as T;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`HOOK_ENVELOPE_INVALID: ${msg}`);
  }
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
