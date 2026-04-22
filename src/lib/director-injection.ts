import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Loads the `using-plugin` skill body and wraps it so Cursor delivers it into the
 * turn-1 system prompt with unavoidable weight. Mirrors the Superpowers injection
 * mechanic: the `<EXTREMELY_IMPORTANT>` fence forces the agent into Director mode
 * independently of Cursor's auto-skill heuristics.
 *
 * @param pluginRoot Absolute path to the plugin install dir (the one that owns `skills/`).
 * @returns Block ready to append to `additional_context`.
 * @throws Propagates any FS error. The caller should catch and log so a missing
 *         skill file never breaks session-start.
 */
export async function loadDirectorInjection(pluginRoot: string): Promise<string> {
  const skillPath = join(pluginRoot, "skills", "using-plugin", "SKILL.md");
  const content = await readFile(skillPath, "utf8");
  return [
    "<EXTREMELY_IMPORTANT>",
    "You have the Paradius Cursor Plugin skills loaded.",
    "",
    "**Below is the full content of your 'using-plugin' skill.** It is the single",
    "source of truth for Director-mode operation. Read it in full and follow it",
    "for every turn of this session unless bypass mode is active.",
    "",
    content.trim(),
    "</EXTREMELY_IMPORTANT>",
  ].join("\n");
}
