import { spawn } from "node:child_process";

/** Resolve a binary name on PATH via `which` / `where`. */
export async function whichBinary(name: string): Promise<string | null> {
  const cmd = process.platform === "win32" ? "where" : "which";
  return new Promise((resolve) => {
    const ch = spawn(cmd, [name], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    ch.stdout?.on("data", (d: Buffer) => {
      out += d.toString("utf8");
    });
    ch.on("error", () => resolve(null));
    ch.on("close", (code) => {
      if (code !== 0) {
        resolve(null);
        return;
      }
      const line = out.trim().split(/\r?\n/)[0]?.trim();
      resolve(line || null);
    });
  });
}
