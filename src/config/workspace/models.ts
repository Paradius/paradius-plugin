import { z } from "zod";

/**
 * Maps conceptual model tiers to short model ids accepted by
 * `agent --model <id>` with `agent --print` (not the bracketed ACP catalog from
 * `session/new`). See `docs/plugin-refactor/08-acp-real-shapes.md` § 10 for why
 * we pivoted off ACP for dispatch.
 *
 * Opus is intentionally absent: Main session may be Opus (implicit); declared
 * roles must not use Opus (see NO-Opus-nested enforcement).
 */
export const CLI_MODEL_IDS = {
  SONNET: "claude-4.6-sonnet-medium-thinking", // coordinator tier + complex executors
  COMPOSER: "composer-2", // executor tier default
  SONNET_LIGHT: "claude-4.5-sonnet-thinking", // optional fallback if SONNET unavailable
} as const satisfies Record<string, string>;

export type ModelAlias = keyof typeof CLI_MODEL_IDS;
export type CliModelId = (typeof CLI_MODEL_IDS)[ModelAlias];

const ALIASES = Object.keys(CLI_MODEL_IDS) as [ModelAlias, ...ModelAlias[]];
export const ModelSchema = z.enum(ALIASES);

/** Resolve a role's conceptual alias to the model id passed to `agent --model`. */
export function resolveModelId(alias: ModelAlias): CliModelId {
  return CLI_MODEL_IDS[alias];
}
