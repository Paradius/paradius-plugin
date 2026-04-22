import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import { resolveWorkspaceCwd } from "../../dist/lib/workspace-resolve.mjs";

describe("resolveWorkspaceCwd", () => {
  /** @type {string} */
  let root;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "paradius-wsresolve-"));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("PARADIUS_CWD wins over every other source", async () => {
    const resolved = await resolveWorkspaceCwd({
      stdinCwd: "/from/stdin",
      stdinWorkspaceRoots: ["/from/roots"],
      env: {
        PARADIUS_CWD: "/from/env",
        CURSOR_PROJECT_DIR: "/from/cursor",
        HOME: "/home/x",
      },
      processCwd: "/from/proc",
    });
    assert.equal(resolved.source, "PARADIUS_CWD");
    assert.equal(resolved.cwd, "/from/env");
  });

  it("stdin workspace_roots[0] takes second priority (string entry)", async () => {
    const resolved = await resolveWorkspaceCwd({
      stdinCwd: "/from/stdin",
      stdinWorkspaceRoots: ["/from/roots"],
      env: { CURSOR_PROJECT_DIR: "/from/cursor", HOME: "/home/x" },
      processCwd: "/from/proc",
    });
    assert.equal(resolved.source, "stdin_workspace_roots");
    assert.equal(resolved.cwd, "/from/roots");
  });

  it("workspace_roots accepts { path } entries", async () => {
    const resolved = await resolveWorkspaceCwd({
      stdinWorkspaceRoots: [{ path: "/from/object/path" }],
      env: { HOME: "/home/x" },
      processCwd: "/from/proc",
    });
    assert.equal(resolved.cwd, "/from/object/path");
    assert.equal(resolved.source, "stdin_workspace_roots");
  });

  it("workspace_roots accepts { uri: 'file://…' } entries", async () => {
    const resolved = await resolveWorkspaceCwd({
      stdinWorkspaceRoots: [{ uri: pathToFileURL("/from/uri/path").href }],
      env: { HOME: "/home/x" },
      processCwd: "/from/proc",
    });
    assert.equal(resolved.cwd, "/from/uri/path");
  });

  it("ignores malformed workspace_roots and moves to next source", async () => {
    const resolved = await resolveWorkspaceCwd({
      stdinWorkspaceRoots: [{ nope: "oops" }],
      env: { CURSOR_PROJECT_DIR: "/from/cursor", HOME: "/home/x" },
      processCwd: "/from/proc",
    });
    assert.equal(resolved.source, "CURSOR_PROJECT_DIR");
  });

  it("WORKSPACE_FOLDER_PATHS uses the first segment", async () => {
    const resolved = await resolveWorkspaceCwd({
      env: { WORKSPACE_FOLDER_PATHS: "/first:/second", HOME: "/home/x" },
      processCwd: "/from/proc",
    });
    assert.equal(resolved.source, "WORKSPACE_FOLDER_PATHS");
    assert.equal(resolved.cwd, "/first");
  });

  it("walk-up finds the nearest ancestor with a .cursor/ marker", async () => {
    const workspace = join(root, "workspace");
    const nested = join(workspace, "a", "b", "c");
    await mkdir(join(workspace, ".cursor"), { recursive: true });
    await mkdir(nested, { recursive: true });
    const resolved = await resolveWorkspaceCwd({
      env: { HOME: root },
      processCwd: nested,
    });
    assert.equal(resolved.source, "walk_up");
    assert.equal(resolved.cwd, workspace);
  });

  it("walk-up is skipped when process.cwd() equals $HOME", async () => {
    const resolved = await resolveWorkspaceCwd({
      env: { HOME: root },
      processCwd: root,
    });
    assert.equal(resolved.source, "process_cwd");
    const walkEntry = resolved.tried.find((t) => t.source === "walk_up");
    assert.ok(walkEntry?.skipped);
  });

  it("falls back to process.cwd() when nothing else matches", async () => {
    const resolved = await resolveWorkspaceCwd({
      env: { HOME: "/home/x" },
      processCwd: "/some/dir",
    });
    assert.equal(resolved.source, "process_cwd");
    assert.equal(resolved.cwd, "/some/dir");
  });

  it("never returns $HOME as the workspace when walk-up lands on it", async () => {
    const resolved = await resolveWorkspaceCwd({
      env: { HOME: root },
      processCwd: root,
    });
    assert.notEqual(resolved.cwd, "");
    assert.equal(resolved.source, "process_cwd");
  });
});
