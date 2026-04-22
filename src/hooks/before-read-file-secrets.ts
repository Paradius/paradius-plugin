import { resolveHookCwd } from "../lib/hook-cwd.js";
import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { logParadius } from "../lib/logger.js";
import { isSecretPath } from "../lib/secrets-match.js";
import { ReadFileStdinSchema } from "./hook-schemas.js";

const HOOK = "before-read-file-secrets";

async function main(): Promise<void> {
  try {
    const raw = await readStdinJson<unknown>();
    const input = ReadFileStdinSchema.parse(raw);
    const path = input.file_path ?? "";
    const { cwd } = await resolveHookCwd(raw);
    if (!isSecretPath(path)) {
      emit({});
      return;
    }
    await logParadius(cwd, {
      event: "hook.beforeReadFileSecrets",
      file_path: path.slice(0, 500),
      decision: "deny",
    });
    emit({
      permission: "deny",
      user_message: `Reading of secrets file blocked by Paradius (path: ${path}).`,
      agent_message:
        "This file path matched the Paradius secret-file catalog (ssh keys, cloud credentials, .env, tfvars, kubeconfig, etc.). " +
        "If the user needs the contents, they must open it outside agent tooling. " +
        "Example-shaped names (*.example, *.sample, *.template) pass through.",
    });
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
