export type Intent = "read" | "modify";
export type DefaultIntent = "read" | "modify" | "ambiguous";

const MODIFY_KEYWORDS = [
  "create",
  "write",
  "implement",
  "add",
  "build",
  "refactor",
  "modify",
  "update",
  "delete",
  "remove",
  "fix",
  "patch",
  "migrate",
  "rename",
  "generate",
];

export function classifyIntent(defaultIntent: DefaultIntent, task: string): Intent {
  if (defaultIntent === "read") return "read";
  if (defaultIntent === "modify") return "modify";
  const lower = task.toLowerCase();
  return MODIFY_KEYWORDS.some((k) => new RegExp(`\\b${k}\\b`).test(lower)) ? "modify" : "read";
}
