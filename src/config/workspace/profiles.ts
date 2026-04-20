import { readFile, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { pathExists, readFirstLine } from "../../lib/fs-utils.js";
import { hasSimplMarker } from "./capabilities.js";

/**
 * Declared organization/scope names. Never heuristically guessed — the user
 * picks one by env var or marker file. Add a new org scope by appending to
 * this tuple (and creating the matching `assets/rules/<name>/` folder).
 */
export const PROFILES = ["simpl", "core"] as const;
export type ProfileName = (typeof PROFILES)[number];

export type DetectionSource = "input" | "active_profile" | "env" | "marker" | "default" | "auto";

export interface ProfileDetection {
  profile: ProfileName;
  source: DetectionSource;
}

/**
 * Callers may pass an explicit `profile` in DispatchInput. When present, it
 * takes priority over env/marker detection. `resolveProfile` centralises the
 * precedence so `session.ts` and hooks agree.
 */
export interface ProfileResolutionInput {
  profile?: ProfileName;
}

function isProfileName(value: string): value is ProfileName {
  return (PROFILES as readonly string[]).includes(value);
}

const APPLICATION_YML_RE = /^application.*\.ya?ml$/i;
const SPRING_APP_NAME_RE = /^\s*name:\s*simpl[-a-z0-9]*\s*$/m;

async function autoDetectProfile(cwd: string): Promise<ProfileName | null> {
  if (await hasSimplMarker(cwd)) return "simpl";

  const pkgPath = join(cwd, "package.json");
  if (await pathExists(pkgPath)) {
    try {
      const raw = await readFile(pkgPath, "utf8");
      const pkg = JSON.parse(raw) as { name?: string };
      if (typeof pkg.name === "string" && pkg.name.startsWith("simpl-")) {
        return "simpl";
      }
    } catch {
      /* ignore */
    }
  }

  if (await pathExists(join(cwd, ".simplrc"))) return "simpl";

  const base = basename(cwd);
  if (/^simpl(-|$)/.test(base)) return "simpl";

  const resDir = join(cwd, "src/main/resources");
  if (await pathExists(resDir)) {
    let entries: string[];
    try {
      entries = await readdir(resDir);
    } catch {
      return null;
    }
    for (const file of entries) {
      if (!APPLICATION_YML_RE.test(file)) continue;
      try {
        const text = await readFile(join(resDir, file), "utf8");
        if (SPRING_APP_NAME_RE.test(text)) return "simpl";
      } catch {
        /* ignore */
      }
    }
  }

  return null;
}

/**
 * Priority: `PARADIUS_ACTIVE_PROFILE` env > `PARADIUS_PROFILE` env > `.paradius-profile` marker at cwd >
 * auto-detect (Simpl signals) > default `core`.
 * The unprefixed `ACTIVE_PROFILE` variable is not read (use `PARADIUS_ACTIVE_PROFILE` only).
 * Returns the matched source so hooks/logs can show how the decision was made.
 */
export async function detectProfile(
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ProfileDetection> {
  const active = env.PARADIUS_ACTIVE_PROFILE?.trim();
  if (active && isProfileName(active)) {
    return { profile: active, source: "active_profile" };
  }

  const envValue = env.PARADIUS_PROFILE?.trim();
  if (envValue && isProfileName(envValue)) {
    return { profile: envValue, source: "env" };
  }

  const markerPath = join(cwd, ".paradius-profile");
  if (await pathExists(markerPath)) {
    const firstLine = await readFirstLine(markerPath);
    if (firstLine && isProfileName(firstLine)) {
      return { profile: firstLine, source: "marker" };
    }
  }

  const auto = await autoDetectProfile(cwd);
  if (auto) return { profile: auto, source: "auto" };

  return { profile: "core", source: "default" };
}

/**
 * Resolve which profile to use for a dispatch.
 *
 * Priority: `input.profile` (explicit override) > `PARADIUS_ACTIVE_PROFILE` env
 * > `PARADIUS_PROFILE` env > `.paradius-profile` marker > auto-detect > default `core`.
 *
 * Tests live in `tests/unit/profiles-resolve.test.mjs`.
 */
export async function resolveProfile(
  input: ProfileResolutionInput,
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ProfileDetection> {
  if (input.profile && isProfileName(input.profile)) {
    return { profile: input.profile, source: "input" };
  }
  return detectProfile(cwd, env);
}
