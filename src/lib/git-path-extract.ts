/**
 * Extract the effective target directory of a git command when the caller
 * redirects it via -C, --git-dir, --work-tree, GIT_DIR=, or GIT_WORK_TREE=.
 * Returns absolute paths only; relative paths return null.
 *
 * Precedence: --work-tree > --git-dir > -C > GIT_WORK_TREE= > GIT_DIR=
 */
export function extractGitTargetPath(command: string): string | null {
  const norm = command.trim();

  const workTreeFlag = /(?:^|\s)--work-tree(?:=|\s+)(\S+)/.exec(norm);
  if (workTreeFlag?.[1]?.startsWith("/")) return workTreeFlag[1];

  const gitDirFlag = /(?:^|\s)--git-dir(?:=|\s+)(\S+)/.exec(norm);
  if (gitDirFlag?.[1]?.startsWith("/")) return gitDirFlag[1];

  const dashC = /(?:^|\s)git\s+-C\s+(\S+)/.exec(norm);
  if (dashC?.[1]?.startsWith("/")) return dashC[1];

  const envWorkTree = /(?:^|\s)GIT_WORK_TREE=(\S+)/.exec(norm);
  if (envWorkTree?.[1]?.startsWith("/")) return envWorkTree[1];

  const envGitDir = /(?:^|\s)GIT_DIR=(\S+)/.exec(norm);
  if (envGitDir?.[1]?.startsWith("/")) return envGitDir[1];

  return null;
}
