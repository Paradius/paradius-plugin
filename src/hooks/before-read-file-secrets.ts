import { emit, emitError, readStdinJson } from "../lib/hook-io.js";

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
    if (!SECRET_PATTERN.test(path)) {
      emit({});
      return;
    }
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
