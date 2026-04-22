import { spawn } from "node:child_process";

export interface StepResult {
  ok: boolean;
  output: string;
  error?: string;
}

export type PnpmScript = "test" | "build" | "paradius-doctor";

/** Default: `pnpm -C <repo> <script>`. */
export async function runPnpmScript(repoPath: string, script: PnpmScript): Promise<StepResult> {
  const { code, out } = await new Promise<{ code: number; out: string }>((resolve, reject) => {
    const child = spawn("pnpm", ["-C", repoPath, script], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout?.on("data", (c: Buffer | string) => {
      out += c.toString();
    });
    child.stderr?.on("data", (c: Buffer | string) => {
      out += c.toString();
    });
    child.on("error", reject);
    child.on("close", (c) => resolve({ code: c ?? 1, out }));
  });
  if (code === 0) return { ok: true, output: out };
  return { ok: false, output: out, error: `pnpm ${script} exited with code ${code}` };
}

/**
 * Run pnpm test, build, paradius-doctor in order. Stops at the first failure.
 * Operates on the repo's current worktree — no stashing, no rewinding, no
 * commits. The caller's uncommitted edits are exactly what gets validated.
 */
export async function stepValidate(
  repoPath: string,
  pnpm: (script: PnpmScript) => Promise<StepResult>,
): Promise<StepResult> {
  const scripts: PnpmScript[] = ["test", "build", "paradius-doctor"];
  for (const script of scripts) {
    const r = await pnpm(script);
    if (!r.ok) {
      return {
        ok: false,
        output: r.output,
        error: r.error ?? `validation failed at pnpm ${script}`,
      };
    }
  }
  return { ok: true, output: "pnpm test, build, paradius-doctor all passed" };
}
