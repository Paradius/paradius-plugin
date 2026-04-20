import { randomBytes } from "node:crypto";
// @ts-check
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const INSTALL_STATE_FILENAME = ".paradius-install-state.json";

const SHA40 = /^[a-f0-9]{40}$/;

export class InvalidInstallStateError extends Error {
  /**
   * @param {string} field
   * @param {string} [detail]
   */
  constructor(field, detail = "") {
    super(detail ? `InvalidInstallState: ${field} (${detail})` : `InvalidInstallState: ${field}`);
    this.name = "InvalidInstallStateError";
  }
}

/**
 * @param {unknown} raw
 * @returns {Record<string, unknown>}
 */
export function parseAndValidateInstallState(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch (e) {
    throw new InvalidInstallStateError("json", e instanceof Error ? e.message : String(e));
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new InvalidInstallStateError("root", "not an object");
  }
  const o = /** @type {Record<string, unknown>} */ (parsed);
  if (o.version !== 1) throw new InvalidInstallStateError("version");
  if (typeof o.installed_sha !== "string" || !SHA40.test(o.installed_sha)) {
    throw new InvalidInstallStateError("installed_sha");
  }
  if (o.previous_sha !== null) {
    if (typeof o.previous_sha !== "string" || !SHA40.test(o.previous_sha)) {
      throw new InvalidInstallStateError("previous_sha");
    }
  }
  if (typeof o.source_path !== "string" || o.source_path.length === 0) {
    throw new InvalidInstallStateError("source_path");
  }
  if (typeof o.tool_version !== "string" || o.tool_version.length === 0) {
    throw new InvalidInstallStateError("tool_version");
  }
  if (typeof o.installed_at !== "string" || Number.isNaN(Date.parse(o.installed_at))) {
    throw new InvalidInstallStateError("installed_at");
  }
  return o;
}

/**
 * @param {string} installDir
 * @param {{ installed_sha: string, previous_sha: string | null, source_path: string, tool_version: string }} input
 */
export async function writeInstallState(installDir, input) {
  const payload = {
    version: 1,
    installed_sha: input.installed_sha,
    previous_sha: input.previous_sha,
    installed_at: new Date().toISOString(),
    source_path: input.source_path,
    tool_version: input.tool_version,
  };
  parseAndValidateInstallState(JSON.stringify(payload));
  await mkdir(installDir, { recursive: true });
  const filePath = join(installDir, INSTALL_STATE_FILENAME);
  const tmp = `${filePath}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  await writeFile(tmp, `${JSON.stringify(payload, null, 2)}\n`);
  await rename(tmp, filePath);
  return filePath;
}

/**
 * @param {string} installDir
 * @returns {Promise<{ kind: "absent" } | { kind: "present", data: Record<string, unknown> } | { kind: "corrupt", error: string }>}
 */
export async function readInstallState(installDir) {
  const filePath = join(installDir, INSTALL_STATE_FILENAME);
  try {
    await access(filePath);
  } catch {
    return { kind: "absent" };
  }
  let raw;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (err) {
    return { kind: "corrupt", error: String(err) };
  }
  try {
    const data = parseAndValidateInstallState(raw);
    return { kind: "present", data };
  } catch (e) {
    const msg = e instanceof InvalidInstallStateError ? e.message : String(e);
    return { kind: "corrupt", error: msg };
  }
}
