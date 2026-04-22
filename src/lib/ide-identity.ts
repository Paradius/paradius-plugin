import { readFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { join } from "node:path";

/**
 * Reads the currently-signed-in IDE user email directly from Cursor's own
 * on-disk state. This is ground truth: Cursor updates it in real time when
 * the user switches accounts via the IDE UI, no hook required.
 *
 * File: `{cursorConfig}/sentry/scope_v3.json`, field `scope.user.email`.
 * Cursor uses the same Sentry instance to tag every error report with the
 * current account, so this stays in sync even if plugins / hooks never run.
 *
 * Cross-platform paths:
 *   - Linux    : `~/.config/Cursor/sentry/scope_v3.json`
 *   - macOS    : `~/Library/Application Support/Cursor/sentry/scope_v3.json`
 *   - Windows  : `%APPDATA%\Cursor\sentry\scope_v3.json`
 *
 * When the file is absent, corrupt, or lacks `scope.user.email`, returns
 * `null` — never throws. Consumers treat null as "IDE identity unknown".
 */
export interface IdeIdentity {
  email: string;
  /** Absolute path read, for debug / trust assessment. */
  source: string;
}

function cursorConfigRoot(): string | null {
  const home = homedir();
  if (!home) return null;
  const os = platform();
  if (os === "darwin") return join(home, "Library", "Application Support", "Cursor");
  if (os === "win32") {
    const appData = process.env.APPDATA?.trim();
    return appData ? join(appData, "Cursor") : join(home, "AppData", "Roaming", "Cursor");
  }
  // linux + anything else: XDG default
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  return xdg ? join(xdg, "Cursor") : join(home, ".config", "Cursor");
}

function scopeFilePath(): string | null {
  const root = cursorConfigRoot();
  return root ? join(root, "sentry", "scope_v3.json") : null;
}

function extractEmail(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const scope = (raw as { scope?: unknown }).scope;
  if (!scope || typeof scope !== "object") return null;
  const user = (scope as { user?: unknown }).user;
  if (!user || typeof user !== "object") return null;
  const email = (user as { email?: unknown }).email;
  if (typeof email !== "string") return null;
  const trimmed = email.trim().toLowerCase();
  if (trimmed.length === 0) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

/** Returns the IDE-side identity, or null when it cannot be determined. */
export async function readIdeIdentity(): Promise<IdeIdentity | null> {
  const path = scopeFilePath();
  if (!path) return null;
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  const email = extractEmail(json);
  if (!email) return null;
  return { email, source: path };
}
