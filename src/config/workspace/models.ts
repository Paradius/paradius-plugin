import { z } from "zod";

/**
 * Maps conceptual model tiers to short model ids accepted by
 * `agent --model <id>` with `agent --print` (not the bracketed ACP catalog from
 * `session/new`). See `docs/plugin-refactor/08-acp-real-shapes.md` § 10 for why
 * we pivoted off ACP for dispatch.
 */
export const CLI_MODEL_IDS = {
  COMPOSER_FAST: "composer-2-fast",
  COMPOSER_STD: "composer-2",
  GPT_MINI: "gpt-5-mini",
  GPT_NANO: "gpt-5.4-nano-medium",
  GEMINI_FLASH: "gemini-3-flash",
  SONNET_MEDIUM: "claude-4.6-sonnet-medium-thinking",
  SONNET_LIGHT: "claude-4.5-sonnet-thinking",
  OPUS_HIGH: "claude-opus-4-7-thinking-high",
  OPUS_MEDIUM: "claude-4.6-opus-high-thinking",
  AUTO: "auto",
} as const satisfies Record<string, string>;

export type ModelAlias = keyof typeof CLI_MODEL_IDS;
export type CliModelId = (typeof CLI_MODEL_IDS)[ModelAlias];

const ALIASES = Object.keys(CLI_MODEL_IDS) as [ModelAlias, ...ModelAlias[]];
export const ModelSchema = z.enum(ALIASES);

/** Resolve a role's conceptual alias to the model id passed to `agent --model`. */
export function resolveModelId(alias: ModelAlias): CliModelId {
  return CLI_MODEL_IDS[alias];
}
