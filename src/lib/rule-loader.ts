import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { CapabilityFlags } from "../config/workspace/capabilities.js";
import type { ProfileName } from "../config/workspace/profiles.js";
import type { RuleToken } from "../config/workspace/rule-tokens.js";

interface LoadRulesOptions {
  tokens: RuleToken[];
  assetsDir: string;
  profile: ProfileName;
  capabilities: CapabilityFlags;
}

function parseToken(token: RuleToken): { raw: string; optional: boolean } {
  if (token.endsWith("?")) return { raw: token.slice(0, -1), optional: true };
  return { raw: token, optional: false };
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

async function loadDirRules(assetsDir: string, name: string): Promise<string> {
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
    mdcFiles.map(async (f) => stripFrontmatter(await readFile(join(dir, f), "utf8"))),
  );
  return chunks.filter(Boolean).join("\n\n");
}

export async function loadRules(opts: LoadRulesOptions): Promise<string> {
  if (opts.tokens.length === 0) return "";
  const parts: string[] = [];
  for (const token of opts.tokens) {
    const { raw, optional } = parseToken(token);
    if (raw === "core") {
      const text = await loadDirRules(opts.assetsDir, "core");
      if (text) parts.push(text);
      continue;
    }

    const capEnabled =
      raw in opts.capabilities ? opts.capabilities[raw as keyof CapabilityFlags] : null;
    if (capEnabled !== null) {
      if (!capEnabled && !optional) {
        throw new Error(`role requires capability ${raw} but workspace lacks it`);
      }
      if (capEnabled) {
        const text = await loadDirRules(opts.assetsDir, raw);
        if (text) parts.push(text);
      }
      continue;
    }

    const profileMatch = opts.profile === raw;
    if (!profileMatch && !optional) {
      throw new Error(`role requires profile ${raw} but active profile is ${opts.profile}`);
    }
    if (profileMatch) {
      const text = await loadDirRules(opts.assetsDir, raw);
      if (text) parts.push(text);
    }
  }
  return parts.join("\n\n");
}
