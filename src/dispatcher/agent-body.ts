import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Matches `{{ include: _includes/<name>.md }}` directives. Whitespace around
 * the colon is tolerated; the path capture is restricted to a conservative
 * charset so malformed directives fail fast rather than silently expanding.
 */
const INCLUDE_RE = /\{\{\s*include:\s*([a-zA-Z0-9_\-./]+)\s*\}\}/g;

/**
 * Non-global twin used for stateless `.test()` calls. Needed because
 * `RegExp.prototype.test` on a `g`-flagged regex is stateful via
 * `lastIndex`, which leaked across consecutive `expandIncludes` invocations
 * and made nested-include detection flaky.
 */
const INCLUDE_PROBE_RE = /\{\{\s*include:\s*[a-zA-Z0-9_\-./]+\s*\}\}/;

/**
 * Allowed prefix for include paths. Restricting to `_includes/` keeps shared
 * role-body snippets isolated and blocks path traversal or sibling-role
 * includes (which would tangle prompt responsibilities).
 */
const ALLOWED_PREFIX = "_includes/";

export interface LoadAgentBodyOptions {
  /** Injection seam for tests. Defaults to `readFile` from `node:fs/promises`. */
  readFileImpl?: (path: string, encoding: "utf8") => Promise<string>;
}

/**
 * Load a role body from `<agentsDir>/<roleName>.md` and expand any
 * `{{ include: _includes/<name>.md }}` directives to their content.
 *
 * Rules:
 * - Includes must start with `_includes/` — no sibling-role or traversal paths.
 * - Nested includes are rejected (the included snippet must be terminal).
 * - A missing include file raises; the caller surfaces it as a dispatch error
 *   so broken role bodies fail loudly instead of shipping half-built prompts.
 */
export async function loadAgentBody(
  agentsDir: string,
  roleName: string,
  options: LoadAgentBodyOptions = {},
): Promise<string> {
  const read = options.readFileImpl ?? readFile;
  const raw = await read(join(agentsDir, `${roleName}.md`), "utf8");
  return expandIncludes(raw, agentsDir, read);
}

async function expandIncludes(
  body: string,
  agentsDir: string,
  read: (path: string, encoding: "utf8") => Promise<string>,
): Promise<string> {
  const matches = [...body.matchAll(INCLUDE_RE)];
  if (matches.length === 0) return body;

  const resolved = await Promise.all(
    matches.map(async (m) => {
      const marker = m[0];
      const relPath = m[1];
      if (!relPath.startsWith(ALLOWED_PREFIX)) {
        throw new Error(
          `agent body include rejected: "${relPath}" must start with "${ALLOWED_PREFIX}"`,
        );
      }
      if (relPath.includes("..")) {
        throw new Error(`agent body include rejected: "${relPath}" contains path traversal`);
      }
      const content = await read(join(agentsDir, relPath), "utf8");
      if (INCLUDE_PROBE_RE.test(content)) {
        throw new Error(
          `agent body include rejected: "${relPath}" contains nested include (not supported)`,
        );
      }
      return { marker, content: content.trimEnd() };
    }),
  );

  let out = body;
  for (const { marker, content } of resolved) {
    out = out.split(marker).join(content);
  }
  return out;
}
