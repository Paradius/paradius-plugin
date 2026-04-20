// @ts-check
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const hooksJsonPath = resolve(pluginRoot, "hooks/hooks-cursor.json");

/**
 * @typedef {Object} HookEntry
 * @property {string} event - "sessionStart" | "preToolUse" | ...
 * @property {string} hookId - derived from command path (e.g. "session-start")
 * @property {string} command
 * @property {string | null} matcher
 * @property {boolean} failClosed
 * @property {number | null} timeout
 */

/**
 * @typedef {Object} HooksSnapshot
 * @property {HookEntry[]} entries
 * @property {{ percent: number, omitting: string[] }} failClosedCoverage
 */

/** @returns {Promise<HooksSnapshot>} */
export async function extractHooks() {
  const raw = await readFile(hooksJsonPath, "utf8");
  const parsed = /** @type {{ hooks: Record<string, any[]> }} */ (JSON.parse(raw));
  /** @type {HookEntry[]} */
  const entries = [];
  for (const [event, list] of Object.entries(parsed.hooks)) {
    if (!Array.isArray(list)) continue;
    for (const h of list) {
      const cmd = /** @type {string} */ (h.command ?? "");
      const match = cmd.match(/dist\/hooks\/([\w-]+)\.mjs/);
      entries.push({
        event,
        hookId: match ? match[1] : cmd,
        command: cmd,
        matcher: typeof h.matcher === "string" ? h.matcher : null,
        failClosed: h.failClosed === true,
        timeout: typeof h.timeout === "number" ? h.timeout : null,
      });
    }
  }
  entries.sort((a, b) =>
    a.event === b.event ? a.hookId.localeCompare(b.hookId) : a.event.localeCompare(b.event),
  );
  const total = entries.length;
  const omitting = entries.filter((e) => !e.failClosed).map((e) => e.hookId);
  const fc = total === 0 ? 0 : Math.round(((total - omitting.length) / total) * 100);
  return {
    entries,
    failClosedCoverage: { percent: fc, omitting },
  };
}
