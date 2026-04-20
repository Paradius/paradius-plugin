import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ensureDevRepo, resolveDevRepo } from "../../dist/lib/plugin-repo.mjs";

describe("plugin-repo", () => {
  let base;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "paradius-plugin-repo-"));
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it("resolveDevRepo uses defaults when env is empty", () => {
    const cfg = resolveDevRepo({});
    assert.match(cfg.path, /\.paradius[/\\]dev-repo$/);
    assert.equal(cfg.upstream, "git@github.com:Paradius/paradius-plugin.git");
  });

  it("resolveDevRepo respects PARADIUS_DEV_REPO", () => {
    const cfg = resolveDevRepo({
      PARADIUS_DEV_REPO: "/custom/dev",
    });
    assert.equal(cfg.path, "/custom/dev");
  });

  it("resolveDevRepo respects PARADIUS_UPSTREAM_URL", () => {
    const cfg = resolveDevRepo({
      PARADIUS_UPSTREAM_URL: "https://example.com/repo.git",
    });
    assert.equal(cfg.upstream, "https://example.com/repo.git");
  });

  it("ensureDevRepo clones when path does not exist", async () => {
    const target = join(base, "new-clone");
    const calls = [];
    const upstream = "git@example.com:test.git";
    await ensureDevRepo(
      { path: target, upstream },
      {
        runGit: async (args) => {
          calls.push(args);
        },
      },
    );
    assert.deepEqual(calls, [["clone", upstream, target]]);
  });

  it("ensureDevRepo pulls when path exists and is a git repo", async () => {
    const target = join(base, "existing");
    await mkdir(target, { recursive: true });
    await mkdir(join(target, ".git"), { recursive: true });
    const calls = [];
    await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          calls.push(args);
        },
      },
    );
    assert.deepEqual(calls, [["-C", target, "pull", "--ff-only", "origin", "main"]]);
  });

  it("ensureDevRepo returns existed-stale when pull fails (e.g. dirty tree)", async () => {
    const target = join(base, "dirty");
    await mkdir(target, { recursive: true });
    await mkdir(join(target, ".git"), { recursive: true });
    const result = await ensureDevRepo(
      { path: target, upstream: "x" },
      {
        runGit: async (args) => {
          if (args[1] === target && args.includes("pull")) {
            throw new Error("pull failed");
          }
        },
      },
    );
    assert.equal(result.action, "existed-stale");
    assert.equal(result.stderr, "pull failed");
  });

  it("ensureDevRepo throws when path exists but is not a git repo", async () => {
    const target = join(base, "not-repo");
    await mkdir(target, { recursive: true });
    await assert.rejects(
      () => ensureDevRepo({ path: target, upstream: "x" }, { runGit: async () => {} }),
      /not a git repo/,
    );
  });

  it("ensureDevRepo throws when path is a file without .git", async () => {
    const target = join(base, "file");
    await writeFile(target, "x", "utf8");
    await assert.rejects(
      () => ensureDevRepo({ path: target, upstream: "x" }, { runGit: async () => {} }),
      /not a git repo/,
    );
  });
});
