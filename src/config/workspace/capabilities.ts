import { join } from "node:path";
import { pathExists } from "../../lib/fs-utils.js";

/**
 * Tech-stack signals detected from reliable disk artifacts. Orthogonal to
 * {@link ./profiles.ts | profile}: a workspace may have any combination of
 * capabilities independent of which organization/scope it belongs to.
 *
 * Add a new capability by inserting one entry. All downstream types and the
 * rule-token schema derive from this object automatically.
 *
 * Detectors MUST key off unambiguous artifacts (manifests, lockfiles, declared
 * dependencies). No heuristics, no filename prefix guessing.
 */
export const CAPABILITIES = {
  flutter: (cwd: string) => pathExists(join(cwd, "pubspec.yaml")),
  // Future examples:
  // kotlin:  (cwd) => pathExists(join(cwd, "build.gradle.kts")),
  // spring:  async (cwd) => await hasSpringDep(cwd),
} as const satisfies Record<string, (cwd: string) => Promise<boolean>>;

export type CapabilityName = keyof typeof CAPABILITIES;
export type CapabilityFlags = Readonly<Record<CapabilityName, boolean>>;

export async function detectCapabilities(cwd: string): Promise<CapabilityFlags> {
  const names = Object.keys(CAPABILITIES) as CapabilityName[];
  const entries = await Promise.all(
    names.map(async (name) => [name, await CAPABILITIES[name](cwd)] as const),
  );
  return Object.freeze(Object.fromEntries(entries)) as CapabilityFlags;
}

export async function isFlutterWorkspace(cwd: string): Promise<boolean> {
  return CAPABILITIES.flutter(cwd);
}
