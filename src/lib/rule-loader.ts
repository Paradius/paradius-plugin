import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { CapabilityFlags } from "../config/workspace/capabilities.js";
import type { ProfileName } from "../config/workspace/profiles.js";
import type { RuleToken } from "../config/workspace/rule-tokens.js";

/**
 * Compound capability composition. When a capability key is active AND its
 * token appears in a role's `rules`, the loader also concatenates each sibling
 * folder listed here. Use sparingly — this is the only escape hatch that
 * breaks the "token name equals folder name" invariant.
 *
 * Current compositions:
 *  - `simpl-spring` → also loads `kotlin-simpl/` (observational SIMPL-Kotlin rules;
 *    split kept separate from canonical `kotlin/` (rule-pack split 2026-04-17).
 */
export const CAPABILITY_SIBLINGS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  "simpl-spring": Object.freeze(["kotlin-simpl"]),
});

export type RuleLoaderTier = "main" | "coordinator" | "executor";

export interface LoadRulesOptions {
  /** Absolute path to `rules/` (contains `core/`, `flutter/`, …). */
  assetsDir: string;
  profile: ProfileName;
  capabilities: CapabilityFlags;
  /** Which tier is consuming rules (controls `main/` and `coordinator/` folders). */
  tier: RuleLoaderTier;
  /**
   * Role rule tokens — used to validate required profile/capability rules and to
   * decide inclusion of `flutter/` and `simpl/`. Use `[]` for Main IDE rules.
   */
  tokens: RuleToken[];
  /** When `plugin-updater`, coordinator tier also loads `assets/docs/internals/*.md` (under plugin root). */
  role?: string;
}

function parseToken(token: RuleToken): { raw: string; optional: boolean } {
  const t = token as string;
  if (t.endsWith("?")) return { raw: t.slice(0, -1), optional: true };
  return { raw: t, optional: false };
}

/** Strip YAML frontmatter for subagent concat; Main IDE still reads raw .mdc with frontmatter. */
export function stripFrontmatter(content: string): string {
  if (!content.startsWith("---")) return content;
  const lines = content.split("\n");
  if (lines[0] !== "---") return content;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") {
      return lines
        .slice(i + 1)
        .join("\n")
        .replace(/^\n+/, "");
    }
  }
  return content;
}

async function loadDirRulesStrip(assetsDir: string, name: string, strip: boolean): Promise<string> {
  const dir = join(assetsDir, name);
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    return "";
  }
  const mdcFiles = files.filter((f) => f.endsWith(".mdc")).sort((a, b) => a.localeCompare(b));
  if (mdcFiles.length === 0) return "";
  const chunks = await Promise.all(
    mdcFiles.map(async (f) => {
      const raw = await readFile(join(dir, f), "utf8");
      return strip ? stripFrontmatter(raw) : raw;
    }),
  );
  return chunks.filter(Boolean).join("\n\n");
}

/**
 * Loads `assets/docs/internals/*.md` for plugin-updater knowledge (rules live in `rules/`; docs stay under `assets/docs/`).
 * Frontmatter is preserved (concatenated as-is).
 */
async function loadInternalsDocs(rulesAssetsDir: string): Promise<string> {
  const dir = join(rulesAssetsDir, "..", "assets", "docs", "internals");
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    return "";
  }
  const mdFiles = files.filter((f) => f.endsWith(".md")).sort((a, b) => a.localeCompare(b));
  if (mdFiles.length === 0) return "";
  const chunks = await Promise.all(mdFiles.map((f) => readFile(join(dir, f), "utf8")));
  return chunks.filter(Boolean).join("\n\n");
}

/**
 * Validates role tokens and resolves which capability-named folders and `simpl/` apply.
 * Mirrors legacy token semantics from the pre–tier-split loader.
 */
export function resolveProfileRuleInclusions(
  tokens: RuleToken[],
  profile: ProfileName,
  capabilities: CapabilityFlags,
): { capabilityDirs: string[]; includeSimpl: boolean } {
  const capabilityDirs = new Set<string>();
  let includeSimpl = false;
  for (const token of tokens) {
    const { raw, optional } = parseToken(token);
    if (raw === "core") continue;

    const capEnabled = raw in capabilities ? capabilities[raw as keyof CapabilityFlags] : null;
    if (capEnabled !== null) {
      if (!capEnabled && !optional) {
        throw new Error(`role requires capability ${raw} but workspace lacks it`);
      }
      if (capEnabled) capabilityDirs.add(raw);
      continue;
    }

    const profileMatch = profile === raw;
    if (!profileMatch && !optional) {
      throw new Error(`role requires profile ${raw} but active profile is ${profile}`);
    }
    if (profileMatch) includeSimpl = true;
  }
  return { capabilityDirs: [...capabilityDirs].sort((a, b) => a.localeCompare(b)), includeSimpl };
}

export async function loadRules(opts: LoadRulesOptions): Promise<string> {
  if (opts.tokens.length === 0 && opts.tier !== "main") {
    return "";
  }
  const { capabilityDirs, includeSimpl } =
    opts.tokens.length === 0
      ? { capabilityDirs: [], includeSimpl: false }
      : resolveProfileRuleInclusions(opts.tokens, opts.profile, opts.capabilities);

  const parts: string[] = [];
  const core = await loadDirRulesStrip(opts.assetsDir, "core", true);
  if (core) parts.push(core);

  if (opts.tier === "main") {
    const main = await loadDirRulesStrip(opts.assetsDir, "main", true);
    if (main) parts.push(main);
  } else if (opts.tier === "coordinator") {
    const coord = await loadDirRulesStrip(opts.assetsDir, "coordinator", true);
    if (coord) parts.push(coord);
  } else if (opts.tier === "executor") {
    const executor = await loadDirRulesStrip(opts.assetsDir, "executor", true);
    if (executor) parts.push(executor);
  }

  for (const dirName of capabilityDirs) {
    const text = await loadDirRulesStrip(opts.assetsDir, dirName, true);
    if (text) parts.push(text);
    const siblings = CAPABILITY_SIBLINGS[dirName] ?? [];
    for (const sibling of siblings) {
      const siblingText = await loadDirRulesStrip(opts.assetsDir, sibling, true);
      if (siblingText) parts.push(siblingText);
    }
  }
  if (includeSimpl) {
    const simpl = await loadDirRulesStrip(opts.assetsDir, "simpl", true);
    if (simpl) parts.push(simpl);
  }

  if (opts.tier === "coordinator" && opts.role === "plugin-updater") {
    const internals = await loadInternalsDocs(opts.assetsDir);
    if (internals) parts.push(internals);
  }

  return parts.join("\n\n");
}
