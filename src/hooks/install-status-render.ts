export type InstallStatusRenderInput =
  | { kind: "absent" }
  | { kind: "corrupt"; error: string }
  | {
      kind: "present";
      installed_sha: string;
      /** `undefined` means git is unavailable or devRepo is not a repo: render as `head=unknown`. */
      head_sha?: string;
      tool_version: string;
      behind?: number;
    };

/** Single context line for session-start (keep concise; target under 80 chars when possible). */
export function renderInstallStatusLine(input: InstallStatusRenderInput): string {
  if (input.kind === "absent") return "install: unknown (no .paradius-install-state.json)";
  if (input.kind === "corrupt") return `install: corrupt (${input.error.slice(0, 48)})`;
  const shortSha = input.installed_sha.slice(0, 8);
  if (!input.head_sha) {
    return `install: present (sha=${shortSha} tool=${input.tool_version} head=unknown)`;
  }
  if (input.installed_sha === input.head_sha) {
    return `install: fresh (sha=${shortSha} tool=${input.tool_version})`;
  }
  const behindMsg = input.behind != null ? ` behind=${input.behind}` : "";
  return `install: stale (i=${shortSha} h=${input.head_sha.slice(0, 8)}${behindMsg})`;
}
