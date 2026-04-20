import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { pathExists } from "./fs-utils.js";

export const PreCompletionConfigSchema = z.object({
  command: z.string().min(1),
  timeout_ms: z.number().int().positive().default(600_000),
  required: z.boolean().default(true),
});
export type PreCompletionConfig = z.infer<typeof PreCompletionConfigSchema>;

export const DEFAULT_PRE_COMPLETION_CONFIG: PreCompletionConfig = {
  command: "pnpm test",
  timeout_ms: 600_000,
  required: true,
};

const FLUTTER_BLOCK = /^flutter:\s*$/m;

async function autoDetectCommand(cwd: string): Promise<string> {
  const pubspec = join(cwd, "pubspec.yaml");
  if (await pathExists(pubspec)) {
    try {
      const text = await readFile(pubspec, "utf8");
      if (FLUTTER_BLOCK.test(text)) return "flutter test";
    } catch {
      /* fall through */
    }
    return "dart test";
  }
  if (
    (await pathExists(join(cwd, "build.gradle.kts"))) ||
    (await pathExists(join(cwd, "build.gradle")))
  ) {
    return "./gradlew test";
  }
  if (await pathExists(join(cwd, "Cargo.toml"))) {
    return "cargo test";
  }
  if (await pathExists(join(cwd, "go.mod"))) {
    return "go test ./...";
  }
  return "pnpm test";
}

export type PreCompletionCommandSource = "file" | "auto" | "default";

export async function effectivePreCompletionCommand(
  cwd: string,
): Promise<{ command: string; source: PreCompletionCommandSource }> {
  const path = join(cwd, ".paradius-precompletion.json");
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const cfg = PreCompletionConfigSchema.parse({ ...DEFAULT_PRE_COMPLETION_CONFIG, ...parsed });
    return { command: cfg.command, source: "file" };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return { command: await autoDetectCommand(cwd), source: "auto" };
    }
    return { command: DEFAULT_PRE_COMPLETION_CONFIG.command, source: "default" };
  }
}

export async function readPreCompletionConfig(cwd: string): Promise<PreCompletionConfig> {
  const path = join(cwd, ".paradius-precompletion.json");
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return PreCompletionConfigSchema.parse({ ...DEFAULT_PRE_COMPLETION_CONFIG, ...parsed });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return {
        ...DEFAULT_PRE_COMPLETION_CONFIG,
        command: await autoDetectCommand(cwd),
      };
    }
    return DEFAULT_PRE_COMPLETION_CONFIG;
  }
}
