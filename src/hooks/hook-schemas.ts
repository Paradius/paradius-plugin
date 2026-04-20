import { z } from "zod";

export const ShellStdinSchema = z
  .object({
    command: z.string().optional(),
    cwd: z.string().optional(),
  })
  .passthrough();

export const ReadFileStdinSchema = z
  .object({
    file_path: z.string().optional(),
  })
  .passthrough();

export const McpDispatchStdinSchema = z
  .object({
    tool_name: z.string().optional(),
    tool_input: z.unknown().optional(),
    tool_output: z.unknown().optional(),
  })
  .passthrough();

export const PreToolTaskStdinSchema = z.object({}).passthrough();

export type ShellStdin = z.infer<typeof ShellStdinSchema>;
export type ReadFileStdin = z.infer<typeof ReadFileStdinSchema>;
