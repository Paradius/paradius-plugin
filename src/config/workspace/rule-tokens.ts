import { z } from "zod";
import { CAPABILITIES, type CapabilityName } from "./capabilities.js";
import { PROFILES, type ProfileName } from "./profiles.js";

/**
 * Tokens a role may declare in its `rules` array. Derived from the capabilities
 * and profiles registries so adding either one auto-extends this enum without
 * manual edits here.
 *
 * Semantics:
 *  - `"core"`               — always loaded.
 *  - `"<capability>"`       — required; loader throws if capability absent.
 *  - `"<capability>?"`      — conditional; loader skips when absent.
 *  - `"<profile>"`          — required; loader throws if active profile != this.
 *  - `"<profile>?"`         — conditional; loader skips when != this.
 */
type BareProfile = Exclude<ProfileName, "core">;

export type RuleToken =
  | "core"
  | CapabilityName
  | `${CapabilityName}?`
  | BareProfile
  | `${BareProfile}?`;

const BARE_PROFILES = PROFILES.filter((p): p is BareProfile => p !== "core");
const CAPABILITY_NAMES = Object.keys(CAPABILITIES) as CapabilityName[];

const ruleTokenValues: RuleToken[] = [
  "core",
  ...CAPABILITY_NAMES,
  ...CAPABILITY_NAMES.map((c) => `${c}?` as const),
  ...BARE_PROFILES,
  ...BARE_PROFILES.map((p) => `${p}?` as const),
];

if (ruleTokenValues.length === 0) {
  throw new Error(
    "paradius: rule token registry is empty; this is a bug in src/config/rule-tokens.ts",
  );
}

export const RULE_TOKENS: readonly RuleToken[] = Object.freeze([...ruleTokenValues]);

export const RuleTokenSchema = z.enum(ruleTokenValues as [RuleToken, ...RuleToken[]]);
