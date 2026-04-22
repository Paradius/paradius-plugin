import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { type OverlayFile, OverlayFileSchema, type ResolvedOverlay } from "./schema.js";

/**
 * Overlay loader. Synchronous on purpose: `resolveModelId` is called on hot
 * paths that are already synchronous (hooks, dispatcher boot). Config files
 * are tiny (<1 KB typical) and read at most once per workspace per process.
 *
 * Precedence (later layers win, `Object.assign`-style):
 *
 *   user config (`~/.paradius/config.json`)
 *     ↓
 *   workspace config (`<cwd>/.cursor-session/paradius.config.json`)
 *     ↓
 *   env vars (`PARADIUS_MODEL_<ALIAS>`, `PARADIUS_ROLE_<NAME>_MODEL`)
 *
 * Missing / malformed files silently produce an empty layer; the user sees
 * the built-in defaults and can `pnpm paradius-whoami` to inspect. We never
 * throw here — bad config must not brick dispatch.
 *
 * Env var normalization: role names use hyphens on disk (`code-reviewer`)
 * but env var keys cannot contain hyphens, so `_` in the env name maps to
 * `-` in the role name. Example:
 *   `PARADIUS_ROLE_CODE_REVIEWER_MODEL=COMPOSER`
 *   → overrides role `code-reviewer` to alias `COMPOSER`.
 */

const ENV_MODEL_PREFIX = "PARADIUS_MODEL_";
const ENV_ROLE_PREFIX = "PARADIUS_ROLE_";
const ENV_ROLE_SUFFIX = "_MODEL";

function safeReadJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

function parseOverlay(raw: unknown): OverlayFile | null {
  if (raw === null || raw === undefined) return null;
  const parsed = OverlayFileSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function userConfigPath(): string | null {
  const override = process.env.PARADIUS_USER_CONFIG?.trim();
  if (override) return override;
  const home = homedir();
  return home ? join(home, ".paradius", "config.json") : null;
}

export function workspaceConfigPath(workspaceCwd: string): string {
  return join(workspaceCwd, ".cursor-session", "paradius.config.json");
}

function readEnvOverrides(): OverlayFile | null {
  const models: Record<string, string> = {};
  const roles: Record<string, { model?: string }> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== "string" || value.length === 0) continue;
    if (key.startsWith(ENV_MODEL_PREFIX)) {
      const alias = key.slice(ENV_MODEL_PREFIX.length);
      if (alias.length > 0) models[alias] = value;
      continue;
    }
    if (key.startsWith(ENV_ROLE_PREFIX) && key.endsWith(ENV_ROLE_SUFFIX)) {
      const mid = key.slice(ENV_ROLE_PREFIX.length, -ENV_ROLE_SUFFIX.length);
      if (mid.length === 0) continue;
      const roleName = mid.toLowerCase().replace(/_/g, "-");
      roles[roleName] = { model: value };
    }
  }
  const hasModels = Object.keys(models).length > 0;
  const hasRoles = Object.keys(roles).length > 0;
  if (!hasModels && !hasRoles) return null;
  return {
    ...(hasModels ? { models } : {}),
    ...(hasRoles ? { roles } : {}),
  };
}

function mergeOverlay(...layers: Array<OverlayFile | null | undefined>): ResolvedOverlay {
  const models: Record<string, string> = {};
  const roles: Record<string, { model?: string }> = {};
  for (const layer of layers) {
    if (!layer) continue;
    if (layer.models) Object.assign(models, layer.models);
    if (layer.roles) {
      for (const [name, cfg] of Object.entries(layer.roles)) {
        roles[name] = { ...roles[name], ...cfg };
      }
    }
  }
  return { models, roles };
}

/**
 * Load the merged overlay for a workspace. Never throws. Not cached on
 * purpose: esbuild emits `models.ts` and `loader.ts` as separate bundles,
 * so a per-module cache would split in two and produce stale reads when
 * env vars change mid-process. The disk-read cost is a couple of small
 * JSON files per dispatch — negligible next to the `cursor-agent` spawn.
 */
export function loadOverlay(workspaceCwd: string): ResolvedOverlay {
  const userPath = userConfigPath();
  const userCfg = userPath ? parseOverlay(safeReadJson(userPath)) : null;
  const workCfg = parseOverlay(safeReadJson(workspaceConfigPath(workspaceCwd)));
  const envCfg = readEnvOverrides();
  return mergeOverlay(userCfg, workCfg, envCfg);
}

/**
 * No-op: retained for API compatibility with tests that pre-dated the
 * cache removal. Intentionally kept rather than breaking the public
 * surface.
 */
export function clearOverlayCache(): void {
  // intentional no-op
}
