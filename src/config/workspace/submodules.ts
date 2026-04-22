import { readFile } from "node:fs/promises";
import { basename, dirname, relative, sep } from "node:path";
import { streamManifestsNamed } from "./capabilities.js";

/**
 * A detected submodule/subproject inside the workspace. Exposed in the
 * session-start context so the director and subagents can pick a concrete
 * `subproject_cwd` without shelling out to discover repo structure.
 */
export interface SubmoduleInfo {
  /** Directory name (e.g. `flo`, `rest-gateway-comms`). Used as a stable label. */
  name: string;
  /** Absolute path to the submodule root. Suitable to pass as `subproject_cwd`. */
  path: string;
  /** Path relative to the workspace root. Mostly for display. */
  relPath: string;
  /** Detected tech stack. Informs which rule bundles and roles apply inside. */
  type: "flutter" | "kotlin-spring" | "kotlin" | "gradle";
}

const SPRING_REGEX =
  /kotlin\(\s*"plugin\.spring"\s*\)|id\(\s*"org\.springframework\.boot"\s*\)|org\.springframework\.boot:spring-boot-dependencies/;
const KOTLIN_REGEX = /\bkotlin\(\s*"jvm"\s*\)/;

function submoduleFromManifest(
  workspaceRoot: string,
  manifestPath: string,
  type: SubmoduleInfo["type"],
): SubmoduleInfo {
  const modulePath = dirname(manifestPath);
  return {
    name: basename(modulePath),
    path: modulePath,
    relPath: relative(workspaceRoot, modulePath) || ".",
    type,
  };
}

/**
 * Walk the workspace and list every detected submodule. Submodules are
 * directories that own a stack-defining manifest (`pubspec.yaml` for Flutter;
 * `build.gradle.kts` for Kotlin/Spring). The workspace root itself is
 * excluded even if it owns a manifest — the goal is to expose *inner* paths
 * the director can pass as `subproject_cwd`.
 */
/**
 * True when `candidate` lives strictly inside `ancestor`. Uses path separator
 * boundaries to avoid false positives like `/foo-bar/` matching `/foo/`.
 */
function isNestedUnder(candidate: string, ancestor: string): boolean {
  const prefix = ancestor.endsWith(sep) ? ancestor : ancestor + sep;
  return candidate.startsWith(prefix);
}

export async function detectSubmodules(workspaceRoot: string): Promise<SubmoduleInfo[]> {
  const raw: SubmoduleInfo[] = [];
  const seen = new Set<string>();

  for await (const manifest of streamManifestsNamed(workspaceRoot, "pubspec.yaml")) {
    const modulePath = dirname(manifest);
    if (modulePath === workspaceRoot) continue;
    if (seen.has(modulePath)) continue;
    seen.add(modulePath);
    raw.push(submoduleFromManifest(workspaceRoot, manifest, "flutter"));
  }

  for await (const manifest of streamManifestsNamed(workspaceRoot, "build.gradle.kts")) {
    const modulePath = dirname(manifest);
    if (modulePath === workspaceRoot) continue;
    if (seen.has(modulePath)) continue;
    let text: string;
    try {
      text = await readFile(manifest, "utf8");
    } catch {
      continue;
    }
    let type: SubmoduleInfo["type"] = "gradle";
    if (SPRING_REGEX.test(text)) type = "kotlin-spring";
    else if (KOTLIN_REGEX.test(text)) type = "kotlin";
    seen.add(modulePath);
    raw.push(submoduleFromManifest(workspaceRoot, manifest, type));
  }

  // Drop any submodule nested inside another detected submodule. This removes
  // Flutter-generated `android/`, `ios/`, `macos/` scaffolding that carries
  // its own build.gradle.kts but is not an independent dispatch target, and
  // similarly suppresses nested Gradle subprojects once the aggregator is
  // already listed.
  const sortedByDepth = [...raw].sort((a, b) => a.path.length - b.path.length);
  const kept: SubmoduleInfo[] = [];
  for (const candidate of sortedByDepth) {
    if (kept.some((k) => isNestedUnder(candidate.path, k.path))) continue;
    kept.push(candidate);
  }

  return kept.sort((a, b) => {
    if (a.type !== b.type) return a.type.localeCompare(b.type);
    return a.relPath.localeCompare(b.relPath);
  });
}

/**
 * Render a compact context block listing detected submodules, grouped by
 * stack. Empty string when nothing is detected (so the director prompt
 * stays clean in mono-stack workspaces).
 */
export function renderSubmodulesBlock(submodules: readonly SubmoduleInfo[]): string {
  if (submodules.length === 0) return "";
  const groups = new Map<SubmoduleInfo["type"], SubmoduleInfo[]>();
  for (const s of submodules) {
    const list = groups.get(s.type) ?? [];
    list.push(s);
    groups.set(s.type, list);
  }
  const lines: string[] = ["[PARADIUS_SUBPROJECTS]"];
  for (const [type, list] of groups) {
    lines.push(`${type}:`);
    for (const s of list) {
      lines.push(`  ${s.name} — ${s.path}`);
    }
  }
  lines.push(
    "Pass subproject_cwd=<absolute path> to paradius_dispatch to scope an executor to one of these.",
  );
  lines.push("[/PARADIUS_SUBPROJECTS]");
  return `\n\n${lines.join("\n")}`;
}
