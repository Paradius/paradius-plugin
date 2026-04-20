import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathExists } from "../../lib/fs-utils.js";

/**
 * Tech-stack signals detected from reliable disk artifacts. Orthogonal to
 * {@link ./profiles.ts | profile}: a workspace may have any combination of
 * capabilities independent of which organization/scope it belongs to.
 *
 * Detectors MUST key off unambiguous artifacts (manifests, lockfiles, declared
 * dependencies). No heuristics, no filename prefix guessing.
 */

const MODULE_SCAN_DEPTH = 3;
const MODULE_SCAN_IGNORE = new Set([
  "node_modules",
  ".gradle",
  "build",
  "out",
  ".git",
  ".idea",
  "dist",
]);

async function* streamModuleBuilds(cwd: string, depth = 0): AsyncGenerator<string> {
  if (depth > MODULE_SCAN_DEPTH) return;
  let entries: Awaited<ReturnType<typeof readdir>>;
  try {
    entries = await readdir(cwd, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (MODULE_SCAN_IGNORE.has(entry.name) || entry.name.startsWith(".")) continue;
      yield* streamModuleBuilds(join(cwd, entry.name), depth + 1);
    } else if (entry.isFile() && entry.name === "build.gradle.kts") {
      yield join(cwd, entry.name);
    }
  }
}

async function hasGradleAggregator(cwd: string): Promise<boolean> {
  const [settings, rootBuild] = await Promise.all([
    pathExists(join(cwd, "settings.gradle.kts")),
    pathExists(join(cwd, "build.gradle.kts")),
  ]);
  return settings && rootBuild;
}

async function hasAnyModuleMatching(cwd: string, regex: RegExp): Promise<boolean> {
  for await (const file of streamModuleBuilds(cwd)) {
    const text = await readFile(file, "utf8");
    if (regex.test(text)) return true;
  }
  return false;
}

const SIMPL_MARKER_REGEX = /group\s*=\s*"com\.simplautomation"|com\.simplautomation:simpl-/;

/** Exported for {@link ./profiles.ts} org-scope auto-detection (Simpl Gradle coordinates). */
export async function hasSimplMarker(cwd: string): Promise<boolean> {
  if (!(await hasGradleAggregator(cwd))) return false;
  return hasAnyModuleMatching(cwd, SIMPL_MARKER_REGEX);
}

export const CAPABILITIES = {
  flutter: (cwd: string) => pathExists(join(cwd, "pubspec.yaml")),

  kotlin: async (cwd: string) => {
    if (!(await hasGradleAggregator(cwd))) return false;
    return hasAnyModuleMatching(cwd, /\bkotlin\(\s*"jvm"\s*\)/);
  },

  spring: async (cwd: string) => {
    if (!(await hasGradleAggregator(cwd))) return false;
    return hasAnyModuleMatching(
      cwd,
      /kotlin\(\s*"plugin\.spring"\s*\)|id\(\s*"org\.springframework\.boot"\s*\)|org\.springframework\.boot:spring-boot-dependencies/,
    );
  },

  "simpl-spring": async (cwd: string) => {
    const [hasKotlin, hasSpring, hasSimpl] = await Promise.all([
      CAPABILITIES.kotlin(cwd),
      CAPABILITIES.spring(cwd),
      hasSimplMarker(cwd),
    ]);
    return hasKotlin && hasSpring && hasSimpl;
  },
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

export async function isSimplSpringWorkspace(cwd: string): Promise<boolean> {
  return CAPABILITIES["simpl-spring"](cwd);
}
