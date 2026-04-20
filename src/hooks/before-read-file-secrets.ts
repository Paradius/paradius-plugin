import { emit, emitError, readStdinJson } from "../lib/hook-io.js";
import { logParadius } from "../lib/logger.js";

const HOOK = "before-read-file-secrets";

const SECRET_PATTERN =
  /(^|\/)\.env$|(^|\/)\.env\.[^./]+$|(^|\/)credentials(\.|$)|\.key$|\.pem$|(^|\/)id_rsa$|(^|\/)id_dsa$|(^|\/)secrets\.json$/;

interface Stdin {
  file_path?: string;
}

async function main(): Promise<void> {
  try {
    const input = await readStdinJson<Stdin>();
    const path = input.file_path ?? "";
    const cwd = process.env.PARADIUS_CWD ?? process.cwd();
    if (!SECRET_PATTERN.test(path)) {
      emit({});
      return;
    }
    logParadius(cwd, {
      event: "hook.beforeReadFileSecrets",
      file_path: path.slice(0, 500),
      decision: "deny",
    });
    emit({
      permission: "deny",
      user_message: `Reading of secrets file blocked by Paradius (path: ${path}).`,
      agent_message:
        "This file path matched the Paradius secret scan. If the user truly needs its contents, they must inspect it outside of agent tooling.",
    });
  } catch (err) {
    emitError(HOOK, err, true);
  }
}

void main();
