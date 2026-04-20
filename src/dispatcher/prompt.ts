import type { ProfileName } from "../config/workspace/profiles.js";

export interface BuildPromptInput {
  roleName: string;
  roleBodyMd: string;
  profile: ProfileName;
  rules: string;
  task: string;
  contextFiles: string[];
}

export function buildPrompt(input: BuildPromptInput): string {
  const contextSection = input.contextFiles.length
    ? `\n[CONTEXT_FILES]\n${input.contextFiles.map((p) => `@${p}`).join("\n")}\n`
    : "";
  return `[PARADIUS_ACTIVE_PROFILE=${input.profile}]
[PARADIUS_RULES_START]
${input.rules}
[PARADIUS_RULES_END]

[ROLE=${input.roleName}]
${input.roleBodyMd}${contextSection}
[TASK]
${input.task}`;
}
