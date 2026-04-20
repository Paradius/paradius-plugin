import type { IncompleteReport } from "./session-reconstruction.js";

export function renderIncompleteBlock(rows: IncompleteReport[]): string {
  if (rows.length === 0) return "";
  const lines: string[] = [];
  lines.push("");
  lines.push("## Incomplete sessions detected");
  lines.push("");
  for (const r of rows) {
    let label = r.kind;
    if (r.kind === "plan-incomplete" && r.pending_subtasks && r.pending_subtasks.length > 0) {
      label = `plan-incomplete, pending: ${r.pending_subtasks.join(", ")}`;
    }
    lines.push(`- ${r.sessionId} (${label})`);
  }
  lines.push("");
  lines.push("To resume one:");
  lines.push("```");
  lines.push(`paradius_recover_session({ session_id: "${rows[0].sessionId}" })`);
  lines.push("```");
  lines.push("");
  lines.push("Then dispatch the next action based on the reconstructed plan.");
  return `${lines.join("\n")}\n`;
}
