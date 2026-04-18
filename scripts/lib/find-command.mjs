import { spawnSync } from "node:child_process";

/** Returns absolute path of `name` on PATH, or null. Works on Linux/macOS/Windows. */
export function findCommand(name) {
  const probe = process.platform === "win32" ? "where" : "which";
  const res = spawnSync(probe, [name], { encoding: "utf8" });
  if (res.status !== 0) return null;
  const line = res.stdout.split(/\r?\n/).find((l) => l.trim().length > 0);
  return line ? line.trim() : null;
}
