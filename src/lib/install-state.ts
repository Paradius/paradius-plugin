import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { atomicWrite } from "./atomic-write.js";

export const INSTALL_STATE_FILENAME = ".paradius-install-state.json";

export const InstallStateSchema = z.object({
  version: z.literal(1),
  installed_sha: z
    .string()
    .length(40)
    .regex(/^[a-f0-9]{40}$/),
  previous_sha: z
    .string()
    .length(40)
    .regex(/^[a-f0-9]{40}$/)
    .nullable(),
  installed_at: z.string(),
  source_path: z.string().min(1),
  tool_version: z.string().min(1),
});

export type InstallState = z.infer<typeof InstallStateSchema>;

export interface WriteInstallStateInput {
  installed_sha: string;
  previous_sha: string | null;
  source_path: string;
  tool_version: string;
}

export async function writeInstallState(
  installDir: string,
  input: WriteInstallStateInput,
): Promise<string> {
  const payload: InstallState = {
    version: 1,
    installed_sha: input.installed_sha,
    previous_sha: input.previous_sha,
    installed_at: new Date().toISOString(),
    source_path: input.source_path,
    tool_version: input.tool_version,
  };
  InstallStateSchema.parse(payload);
  const dir = installDir;
  await mkdir(dir, { recursive: true });
  const path = join(dir, INSTALL_STATE_FILENAME);
  await atomicWrite(path, `${JSON.stringify(payload, null, 2)}\n`);
  return path;
}

export type ReadInstallStateResult =
  | { kind: "absent" }
  | { kind: "corrupt"; error: string }
  | { kind: "present"; data: InstallState };

export async function readInstallState(installDir: string): Promise<ReadInstallStateResult> {
  const path = join(installDir, INSTALL_STATE_FILENAME);
  try {
    await access(path);
  } catch {
    return { kind: "absent" };
  }
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    return { kind: "corrupt", error: err instanceof Error ? err.message : String(err) };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { kind: "corrupt", error: `JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  const res = InstallStateSchema.safeParse(parsed);
  if (!res.success) return { kind: "corrupt", error: res.error.message };
  return { kind: "present", data: res.data };
}
