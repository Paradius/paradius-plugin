import { join } from "node:path";
import { pathExists, readFirstLine } from "../../lib/fs-utils.js";

/**
 * Declared organization/scope names. Never heuristically guessed — the user
 * picks one by env var or marker file. Add a new org scope by appending to
 * this tuple (and creating the matching `assets/rules/<name>/` folder).
 */
export const PROFILES = ["simpl", "core"] as const;
export type ProfileName = (typeof PROFILES)[number];

export type DetectionSource = "input" | "env" | "marker" | "default";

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

/**
 * Priority: `PARADIUS_PROFILE` env > `.paradius-profile` marker at cwd > default `core`.
 * Returns the matched source so hooks/logs can show how the decision was made.
 */
export async function detectProfile(
  cwd: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ProfileDetection> {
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

  return { profile: "core", source: "default" };
}

/**
 * Resolve which profile to use for a dispatch.
 *
 * Priority: `input.profile` (explicit override) > `PARADIUS_PROFILE` env
 * > `.paradius-profile` marker > default `core`.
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
