import { join } from "node:path";
import { pathExists, readFirstLine } from "../../lib/fs-utils.js";

/**
 * Declared organization/scope names. Never heuristically guessed — the user
 * picks one by env var or marker file. Add a new org scope by appending to
 * this tuple (and creating the matching `assets/rules/<name>/` folder).
 */
export const PROFILES = ["simpl", "core"] as const;
export type ProfileName = (typeof PROFILES)[number];

export type DetectionSource = "env" | "marker" | "default";

export interface ProfileDetection {
  profile: ProfileName;
  source: DetectionSource;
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
