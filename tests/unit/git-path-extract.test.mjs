import assert from "node:assert/strict";
import { test } from "node:test";
import { extractGitTargetPath } from "../../dist/lib/git-path-extract.mjs";

test("plain git tag returns null (uses cwd)", () => {
  assert.equal(extractGitTargetPath("git tag v1.2.3"), null);
});

test("git -C /elsewhere extracts /elsewhere", () => {
  assert.equal(extractGitTargetPath("git -C /elsewhere commit -am x"), "/elsewhere");
});

test("git --git-dir=/alt/.git extracts /alt/.git", () => {
  assert.equal(extractGitTargetPath("git --git-dir=/alt/.git status"), "/alt/.git");
});

test("git --work-tree=/foo --git-dir=/foo/.git prefers work-tree", () => {
  const p = extractGitTargetPath("git --work-tree=/foo --git-dir=/foo/.git status");
  assert.equal(p, "/foo");
});

test("GIT_DIR= env prefix is extracted", () => {
  assert.equal(extractGitTargetPath("GIT_DIR=/alt/.git git status"), "/alt/.git");
});

test("GIT_WORK_TREE= env prefix is extracted and takes precedence", () => {
  assert.equal(extractGitTargetPath("GIT_WORK_TREE=/foo GIT_DIR=/foo/.git git status"), "/foo");
});

test("extractGitTargetPath ignores relative paths for safety (null)", () => {
  assert.equal(extractGitTargetPath("git -C ./sub commit"), null);
});
